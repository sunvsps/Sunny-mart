import { bangkokStartOfDay, maskPhone } from '@sunnymart/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { adminAudit, adminName, pageQuery, PAGE_SIZE, paging, reasonSchema } from '../lib/admin-audit.js';
import { conflict, forbidden, notFound } from '../lib/errors.js';
import { MIME_BY_EXT } from '../lib/storage.js';
import { metrics } from '../lib/metrics.js';
import { notify, sendPush } from '../lib/notifications.js';
import { endOrder, maybeComplete, SHOP_ACCEPT_TIMEOUT_MS } from '../lib/order-flow.js';

/** When the API process started: the request/error counters below count from here. */
const STARTED_AT = new Date();
const SLIP_STALE_MS = 24 * 3600_000;
const REPORT_STALE_MS = 48 * 3600_000;

/** Admin (Sunny / นิติ). Every sensitive read and every change is written to the audit log with a reason. */
export const adminRoutes: FastifyPluginAsync = async (app) => {
  const { db, cipher, storage, env, tokens, push } = app.deps;
  app.addHook('preHandler', app.authenticateAdmin);
  const condo = () => env.DEFAULT_CONDO_ID;

  app.get('/admin/session', async (req) => ({ username: adminName(req) }));

  /** Keeps an open console signed in: a fresh 1-hour token while the current one is still valid. */
  app.post('/admin/session/refresh', async (req) => ({ accessToken: await tokens.signAdminAccess(adminName(req)) }));

  /** "สุขภาพระบบวันนี้" plus the queues that need someone. */
  app.get('/admin/health', async () => {
    const since = bangkokStartOfDay();
    const now = Date.now();
    const condoId = condo();
    const [ordersToday, openShops, suspendedShops, slipsWaiting, disputed, stalePending, staleSlips, openReports, staleReports, otpToday, otpUsed, newUsers] = await Promise.all([
      db.order.count({ where: { condoId, placedAt: { gte: since } } }),
      db.shop.count({ where: { condoId, status: { not: 'paused' }, suspendedAt: null } }),
      db.shop.count({ where: { condoId, suspendedAt: { not: null } } }),
      db.payment.count({ where: { status: 'slip_uploaded', order: { condoId } } }),
      db.payment.count({ where: { status: 'not_received', order: { condoId, status: { notIn: ['cancelled', 'rejected'] } } } }),
      db.order.count({ where: { condoId, status: 'pending', roundId: null, placedAt: { lt: new Date(now - SHOP_ACCEPT_TIMEOUT_MS) } } }),
      db.payment.count({ where: { status: 'slip_uploaded', order: { condoId, slipAt: { lt: new Date(now - SLIP_STALE_MS) } } } }),
      db.report.count({ where: { reporter: { condoId }, status: { in: ['open', 'reviewing'] } } }),
      db.report.count({ where: { reporter: { condoId }, status: 'open', createdAt: { lt: new Date(now - REPORT_STALE_MS) } } }),
      db.otpChallenge.count({ where: { createdAt: { gte: since } } }),
      db.otpChallenge.count({ where: { createdAt: { gte: since }, consumedAt: { not: null } } }),
      db.user.count({ where: { condoId, createdAt: { gte: since } } }),
    ]);
    const otpFailRate = otpToday ? Math.round(((otpToday - otpUsed) / otpToday) * 100) : 0;
    const started = Date.now();
    await db.$queryRaw`SELECT 1`;
    return {
      ordersToday, openShops, suspendedShops, slipsWaiting, disputed, stalePending, staleSlips, openReports, staleReports,
      otpToday, otpFailRate, otpAlert: otpToday >= 5 && otpFailRate > 20, newUsers,
      dbMs: Date.now() - started, uptimeSeconds: Math.round(process.uptime()), startedAt: STARTED_AT.toISOString(),
      requests: metrics.requests, errors: metrics.errors,
      pushEnabled: !!push.publicKey,
    };
  });
  app.get('/admin/metrics', async () => metrics);

  app.get('/admin/performance', async req => {
    const { days, channel } = z.object({
      days: z.coerce.number().pipe(z.union([z.literal(7), z.literal(30), z.literal(90)])).default(7),
      channel: z.enum(['all', 'shop', 'listing']).default('all'),
    }).parse(req.query);
    const start = new Date(bangkokStartOfDay().getTime() - (days - 1) * 86400000);
    const rows = await db.$queryRaw<{ day: string; orders: number; completed: number; lost: number; sales: number; gp: number }[]>`
      SELECT to_char(placed_at + interval '7 hours', 'YYYY-MM-DD') AS day,
        count(*)::int AS orders, count(*) FILTER (WHERE status = 'completed')::int AS completed,
        count(*) FILTER (WHERE status IN ('rejected','cancelled'))::int AS lost,
        coalesce(sum(total_satang) FILTER (WHERE status = 'completed'),0)::float8 AS sales,
        coalesce(sum(gp_satang) FILTER (WHERE status = 'completed'),0)::float8 AS gp
      FROM orders WHERE condo_id = ${condo()}::uuid AND placed_at >= ${start}
        AND placed_at <= ${new Date()} AND (${channel}::text = 'all'
        OR (${channel}::text = 'shop' AND shop_id IS NOT NULL)
        OR (${channel}::text = 'listing' AND listing_id IS NOT NULL))
      GROUP BY 1 ORDER BY 1`;
    const byDay = new Map(rows.map(row => [row.day, row]));
    return Array.from({ length: days }, (_, index) => {
      const day = new Date(start.getTime() + index * 86400000 + 7 * 3600000).toISOString().slice(0, 10);
      return byDay.get(day) ?? { day, orders: 0, completed: 0, lost: 0, sales: 0, gp: 0 };
    });
  });

  // ───── orders ─────

  const orderForAdmin = (id: string) => db.order.findFirst({
    where: { id, condoId: condo() },
    include: { payment: true, items: true, shop: { select: { name: true, ownerId: true } }, listing: { select: { title: true, sellerId: true } } },
  });
  const sellerOf = (o: { shop: { ownerId: string } | null; listing: { sellerId: string } | null }) => o.shop?.ownerId ?? o.listing?.sellerId ?? null;

  app.get('/admin/orders/:id', async req => {
    const { id } = req.params as { id: string };
    const order = await db.order.findFirst({ where: { id, condoId: condo() }, select: {
      id: true, number: true, status: true, placedAt: true, acceptedAt: true, droppedAt: true, payRequestedAt: true,
      slipAt: true, completedAt: true, cancelledAt: true, endedAt: true, cancelReason: true, zone: true, note: true,
      totalSatang: true, gpSatang: true, buyer: { select: { id: true, nickname: true, room: true } },
      shop: { select: { id: true, name: true, owner: { select: { id: true, nickname: true } } } },
      listing: { select: { id: true, title: true, seller: { select: { id: true, nickname: true } } } },
      payment: { select: { status: true, method: true, slipKeyEnc: true, confirmedAt: true } },
      items: { select: { name: true, qty: true, unitPriceSatang: true } },
      reports: { select: { id: true, reason: true, status: true } },
    } });
    if (!order) throw notFound();
    const { payment, ...rest } = order;
    return {
      ...rest,
      seller: order.shop?.owner ?? order.listing?.seller ?? null,
      payment: payment ? { status: payment.status, method: payment.method, confirmedAt: payment.confirmedAt, hasSlip: !!payment.slipKeyEnc } : null,
      canCancel: ['pending', 'accepted', 'dropped'].includes(order.status),
      canConfirmPayment: !!payment && ['slip_uploaded', 'not_received'].includes(payment.status) && !['cancelled', 'rejected'].includes(order.status),
    };
  });

  /** An admin ends a stuck or disputed order. Both sides are told why. */
  app.post('/admin/orders/:id/cancel', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const o = await orderForAdmin(id);
    if (!o) throw notFound();
    if (!['pending', 'accepted', 'dropped'].includes(o.status)) throw conflict('bad_state', 'ออเดอร์นี้จบไปแล้ว ยกเลิกไม่ได้');
    await db.$transaction(async (tx) => {
      const ended = await endOrder(tx, o.id, { status: 'cancelled', cancelReason: `แอดมินยกเลิก: ${reason}`, cancelledAt: new Date() }, o.status);
      if (!ended) throw conflict('bad_state', 'สถานะออเดอร์เปลี่ยนแล้ว กรุณาโหลดใหม่');
      // An accepted market order had taken the stock and was not handed over: put it back on sale.
      if (o.status === 'accepted' && o.listingId) {
        const qty = o.items.reduce((sum, i) => sum + i.qty, 0);
        await tx.listing.update({ where: { id: o.listingId }, data: { qty: { increment: qty } } });
        await tx.listing.updateMany({ where: { id: o.listingId, status: 'sold' }, data: { status: 'active' } });
      }
      await adminAudit(tx, req, condo(), { action: 'admin.order_cancel', targetType: 'order', targetId: o.id, before: { status: o.status }, after: { status: 'cancelled' }, reason });
    });
    const body = `ออเดอร์ #${o.number} ถูกยกเลิกโดยแอดมิน: ${reason}`;
    await notify(db, { userId: o.buyerId, kind: 'order_cancelled', title: 'แอดมินยกเลิกออเดอร์', body, href: '/order/' + o.id });
    const sellerId = sellerOf(o);
    if (sellerId) await notify(db, { userId: sellerId, kind: 'order_cancelled', title: 'แอดมินยกเลิกออเดอร์', body, href: '/order/' + o.id });
    return { ok: true };
  });

  /** Settles a payment dispute after the admin checked the slip: the money did arrive. */
  app.post('/admin/orders/:id/confirm-payment', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const o = await orderForAdmin(id);
    if (!o?.payment) throw notFound('ออเดอร์นี้ยังไม่มีการชำระเงิน');
    if (o.status === 'cancelled' || o.status === 'rejected') throw conflict('bad_state', 'ออเดอร์นี้ถูกยกเลิกแล้ว');
    if (!['slip_uploaded', 'not_received'].includes(o.payment.status)) throw conflict('bad_state', 'ออเดอร์นี้ไม่มีสลิปที่รอตรวจหรือข้อโต้แย้งเรื่องเงิน');
    await db.$transaction(async (tx) => {
      await tx.payment.update({ where: { orderId: o.id }, data: { status: 'confirmed', confirmedAt: new Date() } });
      await maybeComplete(tx, o.id);
      await adminAudit(tx, req, condo(), { action: 'admin.payment_confirm', targetType: 'order', targetId: o.id, before: { payment: o.payment!.status }, after: { payment: 'confirmed' }, reason });
    });
    const body = `แอดมินตรวจสอบแล้วว่าได้รับเงินของออเดอร์ #${o.number}`;
    await notify(db, { userId: o.buyerId, kind: 'payment_confirmed', title: 'ยืนยันการชำระเงินแล้ว', body, href: '/order/' + o.id });
    const sellerId = sellerOf(o);
    if (sellerId) await notify(db, { userId: sellerId, kind: 'payment_confirmed', title: 'แอดมินยืนยันการชำระเงิน', body: `${body} · ${reason}`, href: '/order/' + o.id });
    return { ok: true };
  });

  const orderList = pageQuery.extend({
    queue: z.enum(['all', 'slips', 'disputed', 'stale', 'pending', 'cancelled', 'completed', 'accepted', 'dropped']).default('all'),
  });
  app.get('/admin/orders', async req => {
    const { page, q, queue } = orderList.parse(req.query);
    const number = Number(q.replace(/^#/, ''));
    const where = {
      condoId: condo(),
      ...(q && { OR: [
        ...(Number.isSafeInteger(number) && number > 0 && number <= 2147483647 ? [{ number }] : []),
        { shop: { name: { contains: q, mode: 'insensitive' as const } } },
        { listing: { title: { contains: q, mode: 'insensitive' as const } } },
        { buyer: { nickname: { contains: q, mode: 'insensitive' as const } } },
      ] }),
      ...(queue === 'pending' && { status: 'pending' as const }),
      ...(queue === 'stale' && { status: 'pending' as const, roundId: null, placedAt: { lt: new Date(Date.now() - SHOP_ACCEPT_TIMEOUT_MS) } }),
      ...(queue === 'cancelled' && { status: { in: ['cancelled' as const, 'rejected' as const] } }),
      ...((queue === 'completed' || queue === 'accepted' || queue === 'dropped') && { status: queue }),
      ...(queue === 'slips' && { payment: { status: 'slip_uploaded' as const } }),
      ...(queue === 'disputed' && { payment: { status: 'not_received' as const }, status: { notIn: ['cancelled' as const, 'rejected' as const] } }),
    };
    const [items, total] = await Promise.all([
      db.order.findMany({ where, orderBy: { number: 'desc' }, ...paging(page),
        select: { id: true, number: true, placedAt: true, totalSatang: true, status: true,
          shop: { select: { name: true } }, listing: { select: { title: true } },
          payment: { select: { status: true } }, buyer: { select: { nickname: true } } } }),
      db.order.count({ where }),
    ]);
    return { items, total, pageSize: PAGE_SIZE };
  });

  /** Slip image, admin only. Reason goes in the query so the console can load it as a blob; logged every time. */
  app.get('/admin/orders/:id/slip', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.query);
    const o = await db.order.findFirst({ where: { id, condoId: condo() }, include: { payment: true } });
    if (!o?.payment?.slipKeyEnc) throw notFound('ไม่มีสลิป');
    await adminAudit(db, req, condo(), { action: 'admin.view_slip', targetType: 'order', targetId: id, reason });
    const [key, ext] = cipher.decrypt(o.payment.slipKeyEnc).split('|');
    const raw = await storage.get(key!);
    if (!raw) throw notFound('ไม่พบไฟล์สลิป');
    return reply.header('content-type', MIME_BY_EXT[ext ?? 'jpg'] ?? 'image/jpeg').header('cache-control', 'no-store').send(cipher.decryptBytes(raw));
  });

  // ───── reports ─────

  app.get('/admin/reports', async (req) => {
    const { status } = z.object({ status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']).optional() }).parse(req.query);
    const person = { select: { id: true, nickname: true, status: true } };
    const rows = await db.report.findMany({
      where: { reporter: { condoId: condo() }, ...(status ? { status } : { status: { in: ['open', 'reviewing'] } }) },
      include: {
        reporter: person,
        order: { select: { id: true, number: true, buyer: person, shop: { select: { name: true, owner: person } }, listing: { select: { seller: person } } } },
        listing: { select: { id: true, title: true, status: true, seller: person } },
        post: { select: { id: true, title: true, deletedAt: true, author: person } },
        booking: { select: { id: true, number: true, status: true, buyer: person, provider: { select: { name: true, owner: person } } } },
        menuItem: { select: { id: true, name: true, archivedAt: true, shop: { select: { id: true, name: true, owner: person } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => {
      // Who the report is about: the other side of the order or booking, or the author of the item.
      const orderSeller = r.order?.shop?.owner ?? r.order?.listing?.seller ?? null;
      const target = r.order ? (r.order.buyer.id === r.reporterId ? orderSeller : r.order.buyer)
        : r.listing ? r.listing.seller
        : r.post ? r.post.author
        : r.booking ? (r.booking.buyer.id === r.reporterId ? r.booking.provider.owner : r.booking.buyer)
        : r.menuItem ? r.menuItem.shop.owner
        : null;
      return {
        id: r.id, reason: r.reason, detail: r.detail, evidence: r.evidence, status: r.status, result: r.result,
        createdAt: r.createdAt, resolvedAt: r.resolvedAt, reporter: r.reporter, target,
        order: r.order && { id: r.order.id, number: r.order.number, shop: r.order.shop && { name: r.order.shop.name } },
        listing: r.listing && { id: r.listing.id, title: r.listing.title, status: r.listing.status },
        post: r.post && { id: r.post.id, title: r.post.title, deletedAt: r.post.deletedAt, hidden: !!r.post.deletedAt },
        booking: r.booking && { id: r.booking.id, number: r.booking.number, status: r.booking.status, providerName: r.booking.provider.name },
        menuItem: r.menuItem && { id: r.menuItem.id, name: r.menuItem.name, archived: !!r.menuItem.archivedAt, shopId: r.menuItem.shop.id, shopName: r.menuItem.shop.name },
      };
    });
  });

  app.patch('/admin/reports/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = z.object({ status: z.enum(['reviewing', 'resolved', 'dismissed']), result: z.string().trim().max(500).nullish() }).parse(req.body);
    const before = await db.report.findFirst({ where: { id, reporter: { condoId: condo() } } });
    if (!before) throw notFound();
    const r = await db.report.update({
      where: { id },
      data: { status: body.status, result: body.result || null, resolvedAt: body.status === 'reviewing' ? null : new Date() },
    });
    await adminAudit(db, req, condo(), { action: 'admin.report_update', targetType: 'report', targetId: id, before: { status: before.status }, after: { status: r.status, result: r.result } });
    await notify(db, { userId: r.reporterId, kind: 'report_update', title: 'อัปเดตเรื่องร้องเรียน', body: 'สถานะเรื่องของคุณถูกอัปเดตแล้ว', href: '/me' });
    return r;
  });

  // ───── members ─────

  const userList = pageQuery.extend({
    status: z.enum(['all', 'active', 'suspended', 'deleted']).default('all'),
    building: z.enum(['all', 'A', 'B']).default('all'),
    role: z.enum(['all', 'member', 'admin']).default('all'),
  });
  /** Ids of deleted profiles whose name before deletion contains q (from the user.delete_profile snapshot). */
  const deletedIdsByFormerName = async (q: string) =>
    (await db.auditLog.findMany({
      where: { condoId: condo(), action: 'user.delete_profile', before: { path: ['nickname'], string_contains: q } },
      select: { targetId: true },
      take: 100,
    })).flatMap((a) => (a.targetId ? [a.targetId] : []));

  /** What each deleted profile looked like when it was deleted (kept 1 year, see /me/delete). */
  const deletedSnapshots = async (ids: string[]) => {
    const map = new Map<string, Record<string, unknown> & { nickname?: string }>();
    if (!ids.length) return map;
    const logs = await db.auditLog.findMany({ where: { action: 'user.delete_profile', targetType: 'user', targetId: { in: ids } }, orderBy: { at: 'desc' } });
    for (const a of logs) if (a.targetId && !map.has(a.targetId) && a.before && typeof a.before === 'object') map.set(a.targetId, a.before as Record<string, unknown>);
    return map;
  };

  app.get('/admin/users', async (req) => {
    const { page, q, status, building, role } = userList.parse(req.query);
    // Deleted profiles show "ผู้ใช้ที่ลบแล้ว", so also search the name they had (kept in the deletion snapshot).
    const formerIds = q ? await deletedIdsByFormerName(q) : [];
    const where = {
      condoId: condo(),
      ...(status !== 'all' && { status }),
      ...(building !== 'all' && { building }),
      ...(role !== 'all' && { role }),
      ...(q && { OR: [{ nickname: { contains: q, mode: 'insensitive' as const } }, { room: { contains: q, mode: 'insensitive' as const } }, ...(/^\d{4}$/.test(q) ? [{ phoneLast4: q }] : []), ...(formerIds.length ? [{ id: { in: formerIds } }] : [])] }),
    };
    const [rows, total] = await Promise.all([
      db.user.findMany({ where, orderBy: { createdAt: 'desc' }, ...paging(page), include: { shops: { select: { id: true, name: true } } } }),
      db.user.count({ where }),
    ]);
    const snaps = await deletedSnapshots(rows.filter((u) => u.status === 'deleted').map((u) => u.id));
    return {
      total,
      pageSize: PAGE_SIZE,
      items: rows.map((u) => ({
        id: u.id, nickname: u.nickname, room: u.room, building: u.building, status: u.status, role: u.role,
        phoneMasked: u.phoneLast4 ? maskPhone(u.phoneLast4) : '—', unpaidStrikes: u.unpaidStrikes, shops: u.shops, createdAt: u.createdAt.toISOString(),
        deletedAt: u.deletedAt?.toISOString() ?? null, formerNickname: snaps.get(u.id)?.nickname ?? null,
      })),
    };
  });

  app.get('/admin/users/:id', async (req) => {
    const { id } = req.params as { id: string };
    const u = await db.user.findFirst({
      where: { id, condoId: condo() },
      include: {
        shops: { select: { id: true, name: true, status: true, suspendedAt: true } },
        provider: { select: { id: true, name: true } },
        _count: { select: { orders: true, listings: true, posts: true, reports: true, reviews: true } },
      },
    });
    if (!u) throw notFound();
    const orderRow = { id: true, number: true, status: true, placedAt: true, totalSatang: true, shop: { select: { name: true } }, listing: { select: { title: true } }, _count: { select: { reports: true } } } as const;
    const [recentOrders, recentSales, reportsBy, history, snaps] = await Promise.all([
      db.order.findMany({ where: { buyerId: id }, orderBy: { placedAt: 'desc' }, take: 10, select: orderRow }),
      db.order.findMany({ where: { OR: [{ shop: { ownerId: id } }, { listing: { sellerId: id } }] }, orderBy: { placedAt: 'desc' }, take: 10, select: orderRow }),
      db.report.findMany({ where: { reporterId: id }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, reason: true, status: true, createdAt: true } }),
      db.auditLog.findMany({ where: { targetType: 'user', targetId: id }, orderBy: { at: 'desc' }, take: 20 }),
      deletedSnapshots(u.status === 'deleted' ? [id] : []),
    ]);
    const withReports = <O extends { _count: { reports: number } }>({ _count, ...o }: O) => ({ ...o, reports: _count.reports });
    return {
      id: u.id, nickname: u.nickname, room: u.room, building: u.building, status: u.status, role: u.role,
      phoneMasked: u.phoneLast4 ? maskPhone(u.phoneLast4) : '—', email: u.email, emailVerified: !!u.emailVerifiedAt,
      lineLinked: !!u.lineSubject, unpaidStrikes: u.unpaidStrikes, createdAt: u.createdAt.toISOString(),
      shops: u.shops, provider: u.provider, counts: u._count, reportsBy,
      recentOrders: recentOrders.map(withReports), recentSales: recentSales.map(withReports),
      deletedAt: u.deletedAt?.toISOString() ?? null, deletedProfile: snaps.get(id) ?? null,
      history: history.map((h) => ({ id: h.id.toString(), action: h.action, reason: h.reason, at: h.at.toISOString(), admin: (h.after as { adminUsername?: string } | null)?.adminUsername ?? null })),
    };
  });

  app.post('/admin/users/:id/status', async (req) => {
    const { id } = req.params as { id: string };
    const { status, reason } = z.object({ status: z.enum(['active', 'suspended']) }).merge(reasonSchema).parse(req.body);
    const u = await db.user.findFirst({ where: { id, condoId: condo() } });
    if (!u) throw notFound();
    if (u.status === 'deleted') throw conflict('deleted', 'บัญชีนี้ถูกลบแล้ว');
    await db.user.update({ where: { id }, data: { status, ...(status === 'active' ? { unpaidStrikes: 0 } : {}) } });
    if (status === 'suspended') await db.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await adminAudit(db, req, condo(), { action: status === 'suspended' ? 'admin.user_suspend' : 'admin.user_unsuspend', targetType: 'user', targetId: id, before: { status: u.status }, after: { status }, reason });
    if (status === 'active') await notify(db, { userId: id, kind: 'account_restored', title: 'บัญชีของคุณใช้งานได้แล้ว', body: 'แอดมินคืนสิทธิ์การใช้งานบัญชีของคุณแล้ว', href: '/me' });
    return { ok: true };
  });

  /**
   * A resident with role "admin" receives the admin alerts (new reports) in the app and gets a shortcut
   * to the console. It is not an admin login: the console still needs an admin username and password.
   */
  app.post('/admin/users/:id/role', async (req) => {
    const { id } = req.params as { id: string };
    const { role, reason } = z.object({ role: z.enum(['member', 'admin']) }).merge(reasonSchema).parse(req.body);
    const u = await db.user.findFirst({ where: { id, condoId: condo() } });
    if (!u) throw notFound();
    if (u.status !== 'active' && role === 'admin') throw forbidden('inactive', 'ตั้งบัญชีที่ถูกพักหรือลบเป็นผู้รับแจ้งเตือนไม่ได้');
    await db.user.update({ where: { id }, data: { role } });
    await adminAudit(db, req, condo(), { action: role === 'admin' ? 'admin.grant_alerts' : 'admin.revoke_alerts', targetType: 'user', targetId: id, before: { role: u.role }, after: { role }, reason });
    return { ok: true };
  });

  /** Full phone number, admin only. Always logged with who / when / why. */
  app.post('/admin/users/:id/reveal-phone', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const u = await db.user.findFirst({ where: { id, condoId: condo() } });
    if (!u) throw notFound();
    if (!u.phoneEnc) throw notFound('บัญชีนี้ไม่มีเบอร์โทร');
    await adminAudit(db, req, condo(), { action: 'admin.view_phone', targetType: 'user', targetId: id, reason });
    const e164 = cipher.decrypt(u.phoneEnc);
    return { phone: `0${e164.slice(3)}` };
  });

  // ───── announcements ─────

  /** An announcement from the condo office to every active resident (or one building): in-app + push. */
  app.post('/admin/broadcast', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req) => {
    const body = z.object({
      title: z.string().trim().min(3, 'หัวข้ออย่างน้อย 3 ตัวอักษร').max(80),
      body: z.string().trim().min(3, 'ข้อความอย่างน้อย 3 ตัวอักษร').max(300),
      audience: z.enum(['all', 'A', 'B']).default('all'),
    }).parse(req.body);
    const recipients = await db.user.findMany({
      where: { condoId: condo(), status: 'active', ...(body.audience !== 'all' && { building: body.audience }) },
      select: { id: true },
    });
    // A distinct link per announcement, so a new one never replaces the last on the lock screen (push tag = href).
    const href = `/notifications?announcement=${Date.now()}`;
    const rows = recipients.length ? await db.notification.createManyAndReturn({
      data: recipients.map((u) => ({ userId: u.id, kind: 'announcement', title: body.title, body: body.body, href })),
    }) : [];
    for (const row of rows) sendPush(row, { renotify: false });
    await adminAudit(db, req, condo(), { action: 'admin.broadcast', targetType: 'announcement', after: { title: body.title, body: body.body, audience: body.audience, sent: rows.length } });
    return { sent: rows.length };
  });

  app.get('/admin/broadcasts', async () => {
    const rows = await db.auditLog.findMany({ where: { condoId: condo(), action: 'admin.broadcast' }, orderBy: { at: 'desc' }, take: 20 });
    return rows.map((r) => ({ id: r.id.toString(), at: r.at.toISOString(), ...(r.after as { title: string; body: string; audience: string; sent: number; adminUsername: string }) }));
  });

  // ───── audit ─────

  app.get('/admin/audit', async (req) => {
    const { page, pageSize, action } = z
      .object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50), action: z.string().max(50).optional() })
      .parse(req.query);
    const where = { condoId: condo(), ...(action ? { action: { startsWith: action } } : {}) };
    const [rows, total] = await Promise.all([
      db.auditLog.findMany({ where, include: { actor: { select: { nickname: true } } }, orderBy: { at: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      db.auditLog.count({ where }),
    ]);
    return {
      items: rows.map((r) => ({ ...r, id: r.id.toString(), at: r.at.toISOString(), actor: r.actor?.nickname ?? (r.action.startsWith('admin.') ? (r.after as { adminUsername?: string } | null)?.adminUsername ?? 'แอดมิน' : 'ระบบ') })),
      page,
      pageSize,
      total,
    };
  });
};
