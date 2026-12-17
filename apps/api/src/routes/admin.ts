import { bangkokStartOfDay, maskPhone } from '@sunnymart/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { audit } from '../lib/audit.js';
import { notFound } from '../lib/errors.js';
import { MIME_BY_EXT } from '../lib/storage.js';
import { metrics } from '../lib/metrics.js';
import { notify } from '../lib/notifications.js';

const reasonSchema = z.object({ reason: z.string().trim().min(3, 'กรุณาบอกเหตุผล (จะถูกบันทึกไว้)').max(200) });

/** Admin (Sunny / นิติ). Every sensitive read is written to the audit log with a reason. */
export const adminRoutes: FastifyPluginAsync = async (app) => {
  const { db, cipher, storage, env } = app.deps;
  app.addHook('preHandler', app.authenticateAdmin);
  const condo = () => env.DEFAULT_CONDO_ID;
  const adminName = (req: { adminIdentity?: { username: string } }) => req.adminIdentity!.username;

  app.get('/admin/session', async (req) => ({ username: adminName(req) }));

  /** "สุขภาพระบบวันนี้" */
  app.get('/admin/health', async (req) => {
    const since = bangkokStartOfDay();
    const condoId = condo();
    const [ordersToday, openShops, slipsWaiting, openReports, otpToday, otpUsed, newUsers] = await Promise.all([
      db.order.count({ where: { condoId, placedAt: { gte: since } } }),
      db.shop.count({ where: { condoId, status: { not: 'paused' } } }),
      db.payment.count({ where: { status: 'slip_uploaded', order: { condoId } } }),
      db.report.count({ where: { reporter: { condoId }, status: { in: ['open', 'reviewing'] } } }),
      db.otpChallenge.count({ where: { createdAt: { gte: since } } }),
      db.otpChallenge.count({ where: { createdAt: { gte: since }, consumedAt: { not: null } } }),
      db.user.count({ where: { condoId, createdAt: { gte: since } } }),
    ]);
    const otpFailRate = otpToday ? Math.round(((otpToday - otpUsed) / otpToday) * 100) : 0;
    const started = Date.now();
    await db.$queryRaw`SELECT 1`;
    return { ordersToday, openShops, slipsWaiting, openReports, otpToday, otpFailRate, otpAlert: otpToday >= 5 && otpFailRate > 20, newUsers, dbMs: Date.now() - started, uptimeSeconds: Math.round(process.uptime()), requests: metrics.requests, errors: metrics.errors };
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

  app.get('/admin/orders/:id', async req => {
    const { id } = req.params as { id: string };
    const order = await db.order.findFirst({ where: { id, condoId: condo() }, select: {
      number: true, status: true, placedAt: true, acceptedAt: true, droppedAt: true, payRequestedAt: true,
      slipAt: true, completedAt: true, cancelledAt: true, endedAt: true, cancelReason: true,
      totalSatang: true, buyer: { select: { nickname: true } }, shop: { select: { name: true } },
      listing: { select: { title: true } }, payment: { select: { status: true } },
      items: { select: { name: true, qty: true, unitPriceSatang: true } },
      reports: { select: { id: true, reason: true, status: true } },
    } });
    if (!order) throw notFound();
    return order;
  });

  const listQuery = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    q: z.string().trim().max(80).default(''),
    queue: z.enum(['all', 'slips', 'disputed', 'pending', 'cancelled', 'completed', 'accepted', 'dropped']).default('all'),
  });
  app.get('/admin/orders', async req => {
    const { page, q, queue } = listQuery.parse(req.query);
    const number = Number(q.replace(/^#/, ''));
    const where = {
      condoId: condo(),
      ...(q && { OR: [
        ...(Number.isSafeInteger(number) && number > 0 && number <= 2147483647 ? [{ number }] : []),
        { shop: { name: { contains: q, mode: 'insensitive' as const } } },
        { listing: { title: { contains: q, mode: 'insensitive' as const } } },
      ] }),
      ...(queue === 'pending' && { status: 'pending' as const }),
      ...(queue === 'cancelled' && { status: { in: ['cancelled' as const, 'rejected' as const] } }),
      ...((queue === 'completed' || queue === 'accepted' || queue === 'dropped') && { status: queue }),
      ...(queue === 'slips' && { payment: { status: 'slip_uploaded' as const } }),
      ...(queue === 'disputed' && { payment: { status: 'not_received' as const } }),
    };
    const [items, total] = await Promise.all([
      db.order.findMany({ where, orderBy: { number: 'desc' }, skip: (page - 1) * 25, take: 25,
        select: { id: true, number: true, placedAt: true, totalSatang: true, status: true,
          shop: { select: { name: true } }, listing: { select: { title: true } },
          payment: { select: { status: true } }, buyer: { select: { nickname: true } } } }),
      db.order.count({ where }),
    ]);
    return { items, total };
  });

  app.get('/admin/shops', async req => {
    const { page, q } = listQuery.parse(req.query);
    const where = { condoId: condo(), name: { contains: q, mode: 'insensitive' as const } };
    const [items, total] = await Promise.all([
      db.shop.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * 25, take: 25,
        select: { id: true, name: true, category: true, status: true, owner: { select: { nickname: true } },
          _count: { select: { orders: true, reviews: true } } } }),
      db.shop.count({ where }),
    ]);
    return { items, total };
  });

  app.get('/admin/reports', async (req) => {
    const { status } = z.object({ status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']).optional() }).parse(req.query);
    const rows = await db.report.findMany({
      where: { reporter: { condoId: condo() }, ...(status ? { status } : { status: { in: ['open', 'reviewing'] } }) },
      include: {
        reporter: { select: { id: true, nickname: true } },
        order: { select: { id: true, number: true, buyerId: true, shop: { select: { name: true, ownerId: true } }, listing: { select: { sellerId: true } } } },
        listing: { select: { id: true, title: true, status: true, sellerId: true } },
        post: { select: { id: true, title: true, deletedAt: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows;
  });

  app.patch('/admin/reports/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = z.object({ status: z.enum(['reviewing', 'resolved', 'dismissed']), result: z.string().trim().max(500).nullish() }).parse(req.body);
    const before = await db.report.findFirst({ where: { id, reporter: { condoId: condo() } } });
    if (!before) throw notFound();
    const r = await db.report.update({
      where: { id },
      data: { status: body.status, result: body.result ?? null, resolvedAt: body.status === 'reviewing' ? null : new Date() },
    });
    await audit(db, { condoId: condo(), actorId: null, action: 'admin.report_update', targetType: 'report', targetId: id, before: { status: before.status }, after: { status: r.status, result: r.result, adminUsername: adminName(req) }, ip: req.ip });
    await notify(db, { userId: r.reporterId, kind: 'report_update', title: 'อัปเดตเรื่องร้องเรียน', body: 'สถานะเรื่องของคุณถูกอัปเดตแล้ว', href: '/me' });
    return r;
  });

  app.get('/admin/users', async (req) => {
    const { q, deleted } = z.object({ q: z.string().trim().max(30).optional(), deleted: z.enum(['1']).optional() }).parse(req.query);
    // Deleted profiles show "ผู้ใช้ที่ลบแล้ว", so also search the name they had (kept in the audit snapshot).
    const formerIds = q
      ? (await db.auditLog.findMany({
          where: { condoId: condo(), action: 'user.delete_profile', before: { path: ['nickname'], string_contains: q } },
          select: { targetId: true },
          take: 100,
        })).flatMap((a) => (a.targetId ? [a.targetId] : []))
      : [];
    const rows = await db.user.findMany({
      where: {
        condoId: condo(),
        ...(deleted ? { status: 'deleted' as const } : {}),
        ...(q ? { OR: [{ nickname: { contains: q, mode: 'insensitive' } }, { phoneLast4: q }, { room: q }, { id: { in: formerIds } }] } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { shops: { select: { id: true, name: true } } },
    });
    // Deleted profiles: show who they were (snapshot saved at deletion) so fraud can be followed up.
    const deletedIds = rows.filter((u) => u.status === 'deleted').map((u) => u.id);
    const snaps = deletedIds.length
      ? await db.auditLog.findMany({ where: { action: 'user.delete_profile', targetType: 'user', targetId: { in: deletedIds } }, orderBy: { at: 'desc' } })
      : [];
    const before = new Map<string, unknown>();
    for (const a of snaps) if (a.targetId && !before.has(a.targetId)) before.set(a.targetId, a.before);
    // Their trades, newest first: what they bought or sold before leaving, and any complaints on them.
    const trades = deletedIds.length
      ? await db.order.findMany({
          where: { condoId: condo(), OR: [{ buyerId: { in: deletedIds } }, { shop: { ownerId: { in: deletedIds } } }, { listing: { sellerId: { in: deletedIds } } }] },
          orderBy: { placedAt: 'desc' },
          take: 300,
          select: {
            id: true, number: true, status: true, placedAt: true, endedAt: true, totalSatang: true, buyerId: true,
            shop: { select: { name: true, ownerId: true } }, listing: { select: { title: true, sellerId: true } },
            payment: { select: { status: true } }, _count: { select: { reports: true } },
          },
        })
      : [];
    const history = new Map<string, { id: string; number: number; role: 'buyer' | 'seller'; what: string; status: string; payment: string | null; totalSatang: number; placedAt: string; reports: number }[]>();
    for (const o of trades) {
      const sellerId = o.shop?.ownerId ?? o.listing?.sellerId;
      for (const [uid, role] of [[o.buyerId, 'buyer'], [sellerId, 'seller']] as const) {
        if (!uid || !deletedIds.includes(uid)) continue;
        const list = history.get(uid) ?? [];
        if (list.length < 20) list.push({ id: o.id, number: o.number, role, what: o.shop?.name ?? o.listing?.title ?? '—', status: o.status, payment: o.payment?.status ?? null, totalSatang: o.totalSatang, placedAt: o.placedAt.toISOString(), reports: o._count.reports });
        history.set(uid, list);
      }
    }
    return rows.map((u) => ({
      id: u.id,
      nickname: u.nickname,
      building: u.building,
      status: u.status,
      role: u.role,
      phoneMasked: u.phoneLast4 ? maskPhone(u.phoneLast4) : '—',
      unpaidStrikes: u.unpaidStrikes,
      shops: u.shops,
      createdAt: u.createdAt.toISOString(),
      room: u.room,
      deletedAt: u.deletedAt?.toISOString() ?? null,
      deletedProfile: (before.get(u.id) ?? null) as Record<string, unknown> | null,
      trades: history.get(u.id) ?? [],
    }));
  });

  app.post('/admin/users/:id/status', async (req) => {
    const { id } = req.params as { id: string };
    const { status, reason } = z.object({ status: z.enum(['active', 'suspended']), reason: z.string().trim().min(3).max(200) }).parse(req.body);
    const u = await db.user.findFirst({ where: { id, condoId: condo() } });
    if (!u) throw notFound();
    await db.user.update({ where: { id }, data: { status, ...(status === 'active' ? { unpaidStrikes: 0 } : {}) } });
    if (status === 'suspended') await db.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(db, { condoId: condo(), actorId: null, action: status === 'suspended' ? 'admin.user_suspend' : 'admin.user_unsuspend', targetType: 'user', targetId: id, before: { status: u.status }, after: { status, adminUsername: adminName(req) }, reason, ip: req.ip });
    return { ok: true };
  });

  /** Full phone number, admin only. Always logged with who / when / why. */
  app.post('/admin/users/:id/reveal-phone', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const u = await db.user.findFirst({ where: { id, condoId: condo() } });
    if (!u) throw notFound();
    if (!u.phoneEnc) throw notFound('บัญชีนี้ไม่มีเบอร์โทร');
    await audit(db, { condoId: condo(), actorId: null, action: 'admin.view_phone', targetType: 'user', targetId: id, after: { adminUsername: adminName(req) }, reason, ip: req.ip });
    const e164 = cipher.decrypt(u.phoneEnc);
    return { phone: `0${e164.slice(3)}` };
  });

  /** Slip image, admin only. Reason goes in the query so an <img> can load it; logged every time. */
  app.get('/admin/orders/:id/slip', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.query);
    const o = await db.order.findFirst({ where: { id, condoId: condo() }, include: { payment: true } });
    if (!o?.payment?.slipKeyEnc) throw notFound('ไม่มีสลิป');
    await audit(db, { condoId: condo(), actorId: null, action: 'admin.view_slip', targetType: 'order', targetId: id, after: { adminUsername: adminName(req) }, reason, ip: req.ip });
    const [key, ext] = cipher.decrypt(o.payment.slipKeyEnc).split('|');
    const raw = await storage.get(key!);
    if (!raw) throw notFound('ไม่พบไฟล์สลิป');
    return reply.header('content-type', MIME_BY_EXT[ext ?? 'jpg'] ?? 'image/jpeg').header('cache-control', 'no-store').send(cipher.decryptBytes(raw));
  });

  app.post('/admin/listings/:id/hide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const l = await db.listing.findFirst({ where: { id, condoId: condo() } });
    if (!l) throw notFound();
    await db.listing.update({ where: { id }, data: { status: 'hidden' } });
    await audit(db, { condoId: condo(), actorId: null, action: 'admin.listing_hide', targetType: 'listing', targetId: id, before: { status: l.status }, after: { status: 'hidden', adminUsername: adminName(req) }, reason, ip: req.ip });
    return { ok: true };
  });

  /** Takes a reported post off the board. The author's words stay in the audit log for the record. */
  app.post('/admin/posts/:id/hide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const p = await db.post.findFirst({ where: { id, deletedAt: null, author: { condoId: condo() } } });
    if (!p) throw notFound();
    await db.$transaction(async (tx) => {
      await tx.post.update({ where: { id }, data: { deletedAt: new Date() } });
      await audit(tx, { condoId: condo(), actorId: null, action: 'admin.post_hide', targetType: 'post', targetId: id, before: { title: p.title, tag: p.tag, body: p.body, photoUrls: p.photoUrls }, after: { deleted: true, adminUsername: adminName(req) }, reason, ip: req.ip });
    });
    return { ok: true };
  });

  app.post('/admin/menu/:id/hide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const m = await db.menuItem.findFirst({ where: { id, shop: { condoId: condo() } } });
    if (!m) throw notFound();
    await db.menuItem.update({ where: { id }, data: { archivedAt: new Date() } });
    await audit(db, { condoId: condo(), actorId: null, action: 'admin.menu_hide', targetType: 'menu_item', targetId: id, after: { adminUsername: adminName(req) }, reason, ip: req.ip });
    return { ok: true };
  });

  /** GP is 0% during the trial (decision #6); kept per shop for phase 2. */
  app.post('/admin/shops/:id/gp', async (req) => {
    const { id } = req.params as { id: string };
    const { gpBps, reason } = z.object({ gpBps: z.number().int().min(0).max(1000), reason: z.string().trim().min(3).max(200) }).parse(req.body);
    const s = await db.shop.findFirst({ where: { id, condoId: condo() } });
    if (!s) throw notFound();
    await db.shop.update({ where: { id }, data: { gpBps } });
    await audit(db, { condoId: condo(), actorId: null, action: 'admin.set_gp', targetType: 'shop', targetId: id, before: { gpBps: s.gpBps }, after: { gpBps, adminUsername: adminName(req) }, reason, ip: req.ip });
    return { ok: true };
  });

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
