import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { ListingStatus } from '../db.js';
import { adminAudit, pageQuery, PAGE_SIZE, paging, reasonSchema } from '../lib/admin-audit.js';
import { conflict, notFound } from '../lib/errors.js';
import { notify } from '../lib/notifications.js';
import { shopRatings } from '../lib/shop.js';

const person = { select: { id: true, nickname: true, status: true } };

/** Admin moderation of what residents publish: shops and menus, listings, board posts, services, reviews. */
export const adminContentRoutes: FastifyPluginAsync = async (app) => {
  const { db, env } = app.deps;
  app.addHook('preHandler', app.authenticateAdmin);
  const condo = () => env.DEFAULT_CONDO_ID;

  // ───── shops and menus ─────

  const shopList = pageQuery.extend({ status: z.enum(['all', 'active', 'paused', 'suspended']).default('all') });
  app.get('/admin/shops', async req => {
    const { page, q, status } = shopList.parse(req.query);
    const where = {
      condoId: condo(),
      ...(q && { OR: [{ name: { contains: q, mode: 'insensitive' as const } }, { owner: { nickname: { contains: q, mode: 'insensitive' as const } } }] }),
      ...(status === 'active' && { status: { not: 'paused' as const }, suspendedAt: null }),
      ...(status === 'paused' && { status: 'paused' as const, suspendedAt: null }),
      ...(status === 'suspended' && { suspendedAt: { not: null } }),
    };
    const [items, total] = await Promise.all([
      db.shop.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...paging(page),
        select: { id: true, name: true, category: true, status: true, gpBps: true, suspendedAt: true, owner: { select: { id: true, nickname: true } },
          _count: { select: { orders: true, reviews: true } } } }),
      db.shop.count({ where }),
    ]);
    return { items, total, pageSize: PAGE_SIZE };
  });

  app.get('/admin/shops/:id', async req => {
    const { id } = req.params as { id: string };
    const s = await db.shop.findFirst({
      where: { id, condoId: condo() },
      include: {
        owner: { select: { id: true, nickname: true, room: true, status: true } },
        menuItems: { orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, { sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, priceSatang: true, photoUrl: true, soldOut: true, archivedAt: true } },
        _count: { select: { orders: true, reviews: true } },
      },
    });
    if (!s) throw notFound();
    const [ratings, completed, hiddenReviews] = await Promise.all([
      shopRatings(db, [s.id]),
      db.order.count({ where: { shopId: s.id, status: 'completed' } }),
      db.review.count({ where: { shopId: s.id, hiddenAt: { not: null } } }),
    ]);
    return {
      id: s.id, name: s.name, category: s.category, photoUrl: s.photoUrl, bio: s.bio, mode: s.mode, status: s.status,
      gpBps: s.gpBps, suspendedAt: s.suspendedAt, suspendReason: s.suspendReason, createdAt: s.createdAt,
      owner: s.owner, menu: s.menuItems, counts: { ...s._count, completed, hiddenReviews }, rating: ratings.get(s.id) ?? null,
    };
  });

  /** Takes a shop off the market. The owner cannot reopen it until an admin lifts the suspension. */
  app.post('/admin/shops/:id/suspend', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const s = await db.shop.findFirst({ where: { id, condoId: condo() } });
    if (!s) throw notFound();
    if (s.suspendedAt) throw conflict('already_suspended', 'ร้านนี้ถูกระงับอยู่แล้ว');
    await db.shop.update({ where: { id }, data: { suspendedAt: new Date(), suspendReason: reason, status: 'paused', availabilityMode: 'manual', busyUntil: null } });
    await adminAudit(db, req, condo(), { action: 'admin.shop_suspend', targetType: 'shop', targetId: id, before: { status: s.status }, after: { suspended: true }, reason });
    await notify(db, { userId: s.ownerId, kind: 'shop_suspended', title: 'ร้านของคุณถูกระงับชั่วคราว', body: `แอดมินระงับร้าน ${s.name}: ${reason}`, href: '/seller' });
    return { ok: true };
  });

  app.post('/admin/shops/:id/unsuspend', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const s = await db.shop.findFirst({ where: { id, condoId: condo() } });
    if (!s) throw notFound();
    if (!s.suspendedAt) throw conflict('not_suspended', 'ร้านนี้ไม่ได้ถูกระงับ');
    await db.shop.update({ where: { id }, data: { suspendedAt: null, suspendReason: null } });
    await adminAudit(db, req, condo(), { action: 'admin.shop_unsuspend', targetType: 'shop', targetId: id, after: { suspended: false }, reason });
    await notify(db, { userId: s.ownerId, kind: 'shop_restored', title: 'ปลดระงับร้านแล้ว', body: `${s.name} กลับมาเปิดร้านได้แล้ว (ร้านยังพักอยู่ กดเปิดร้านเมื่อพร้อม)`, href: '/seller' });
    return { ok: true };
  });

  /** GP is 0% during the trial (decision #6); kept per shop for phase 2. */
  app.post('/admin/shops/:id/gp', async (req) => {
    const { id } = req.params as { id: string };
    const { gpBps, reason } = z.object({ gpBps: z.number().int().min(0).max(1000) }).merge(reasonSchema).parse(req.body);
    const s = await db.shop.findFirst({ where: { id, condoId: condo() } });
    if (!s) throw notFound();
    await db.shop.update({ where: { id }, data: { gpBps } });
    await adminAudit(db, req, condo(), { action: 'admin.set_gp', targetType: 'shop', targetId: id, before: { gpBps: s.gpBps }, after: { gpBps }, reason });
    return { ok: true };
  });

  const menuItem = async (id: string) => {
    const m = await db.menuItem.findFirst({ where: { id, shop: { condoId: condo() } } });
    if (!m) throw notFound();
    return m;
  };
  app.post('/admin/menu/:id/hide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const m = await menuItem(id);
    await db.menuItem.update({ where: { id }, data: { archivedAt: new Date() } });
    await adminAudit(db, req, condo(), { action: 'admin.menu_hide', targetType: 'menu_item', targetId: id, after: { name: m.name }, reason });
    return { ok: true };
  });
  app.post('/admin/menu/:id/restore', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const m = await menuItem(id);
    if (!m.archivedAt) throw conflict('not_hidden', 'เมนูนี้แสดงอยู่แล้ว');
    await db.menuItem.update({ where: { id }, data: { archivedAt: null } });
    await adminAudit(db, req, condo(), { action: 'admin.menu_restore', targetType: 'menu_item', targetId: id, after: { name: m.name }, reason });
    return { ok: true };
  });

  // ───── market listings ─────

  const listingList = pageQuery.extend({ status: z.enum(['all', 'active', 'pending', 'sold', 'closed', 'hidden']).default('all') });
  app.get('/admin/listings', async (req) => {
    const { page, q, status } = listingList.parse(req.query);
    const where = {
      condoId: condo(),
      ...(status !== 'all' && { status }),
      ...(q && { OR: [{ title: { contains: q, mode: 'insensitive' as const } }, { seller: { nickname: { contains: q, mode: 'insensitive' as const } } }] }),
    };
    const [items, total] = await Promise.all([
      db.listing.findMany({ where, orderBy: { createdAt: 'desc' }, ...paging(page),
        select: { id: true, title: true, kind: true, category: true, status: true, priceSatang: true, qty: true, createdAt: true, photoUrls: true,
          seller: { select: { id: true, nickname: true } }, _count: { select: { orders: true, reports: true } } } }),
      db.listing.count({ where }),
    ]);
    return { items, total, pageSize: PAGE_SIZE };
  });

  app.post('/admin/listings/:id/hide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const l = await db.listing.findFirst({ where: { id, condoId: condo() } });
    if (!l) throw notFound();
    if (l.status === 'hidden') throw conflict('already_hidden', 'ประกาศนี้ถูกซ่อนอยู่แล้ว');
    await db.listing.update({ where: { id }, data: { status: 'hidden' } });
    await adminAudit(db, req, condo(), { action: 'admin.listing_hide', targetType: 'listing', targetId: id, before: { status: l.status }, after: { status: 'hidden' }, reason });
    await notify(db, { userId: l.sellerId, kind: 'listing_hidden', title: 'ประกาศของคุณถูกซ่อน', body: `แอดมินซ่อน "${l.title}": ${reason}`, href: '/me' });
    return { ok: true };
  });

  /** Puts a hidden listing back in the state it had before the admin hid it. */
  app.post('/admin/listings/:id/unhide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const l = await db.listing.findFirst({ where: { id, condoId: condo() } });
    if (!l) throw notFound();
    if (l.status !== 'hidden') throw conflict('not_hidden', 'ประกาศนี้ไม่ได้ถูกซ่อน');
    const hid = await db.auditLog.findFirst({ where: { action: 'admin.listing_hide', targetType: 'listing', targetId: id }, orderBy: { at: 'desc' } });
    const previous = (hid?.before as { status?: ListingStatus } | null)?.status;
    const status: ListingStatus = previous && previous !== 'hidden' ? previous : 'closed';
    await db.listing.update({ where: { id }, data: { status } });
    await adminAudit(db, req, condo(), { action: 'admin.listing_unhide', targetType: 'listing', targetId: id, before: { status: 'hidden' }, after: { status }, reason });
    return { ok: true, status };
  });

  // ───── board posts and comments ─────

  /** A deleted post was hidden by an admin (restorable) or deleted by its author (left alone). */
  async function hiddenByAdmin(ids: string[]) {
    if (!ids.length) return new Set<string>();
    const rows = await db.auditLog.findMany({
      where: { targetType: 'post', targetId: { in: ids }, action: { in: ['post.delete', 'admin.post_hide', 'admin.post_restore'] } },
      orderBy: { at: 'desc' },
      select: { targetId: true, action: true },
    });
    const latest = new Map<string, string>();
    for (const r of rows) if (r.targetId && !latest.has(r.targetId)) latest.set(r.targetId, r.action);
    return new Set([...latest].filter(([, action]) => action === 'admin.post_hide').map(([id]) => id));
  }

  const postList = pageQuery.extend({ state: z.enum(['all', 'visible', 'hidden']).default('visible') });
  app.get('/admin/posts', async (req) => {
    const { page, q, state } = postList.parse(req.query);
    const where = {
      author: { condoId: condo() },
      ...(state === 'visible' && { deletedAt: null }),
      ...(state === 'hidden' && { deletedAt: { not: null } }),
      ...(q && { OR: [{ title: { contains: q, mode: 'insensitive' as const } }, { body: { contains: q, mode: 'insensitive' as const } }, { author: { nickname: { contains: q, mode: 'insensitive' as const } } }] }),
    };
    const [rows, total] = await Promise.all([
      db.post.findMany({ where, orderBy: { createdAt: 'desc' }, ...paging(page),
        select: { id: true, title: true, tag: true, createdAt: true, deletedAt: true, author: person, _count: { select: { comments: true, reports: true, likes: true } } } }),
      db.post.count({ where }),
    ]);
    const byAdmin = await hiddenByAdmin(rows.filter((p) => p.deletedAt).map((p) => p.id));
    return { total, pageSize: PAGE_SIZE, items: rows.map((p) => ({ ...p, hiddenByAdmin: byAdmin.has(p.id) })) };
  });

  app.get('/admin/posts/:id', async (req) => {
    const { id } = req.params as { id: string };
    const p = await db.post.findFirst({
      where: { id, author: { condoId: condo() } },
      include: {
        author: person,
        comments: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, body: true, photoUrls: true, createdAt: true, hiddenAt: true, deletedAt: true, parentId: true, author: person } },
      },
    });
    if (!p) throw notFound();
    return { ...p, hiddenByAdmin: p.deletedAt ? (await hiddenByAdmin([p.id])).has(p.id) : false };
  });

  app.post('/admin/posts/:id/hide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const p = await db.post.findFirst({ where: { id, author: { condoId: condo() } } });
    if (!p) throw notFound();
    if (p.deletedAt) throw conflict('already_hidden', 'กระทู้นี้ถูกซ่อนหรือลบแล้ว');
    // The author's words stay in the audit log for the record.
    await db.$transaction(async (tx) => {
      await tx.post.update({ where: { id }, data: { deletedAt: new Date() } });
      await adminAudit(tx, req, condo(), { action: 'admin.post_hide', targetType: 'post', targetId: id, before: { title: p.title, tag: p.tag, body: p.body, photoUrls: p.photoUrls }, after: { deleted: true }, reason });
    });
    await notify(db, { userId: p.authorId, kind: 'post_hidden', title: 'กระทู้ของคุณถูกซ่อน', body: `แอดมินซ่อน "${p.title}": ${reason}`, href: '/board' });
    return { ok: true };
  });

  app.post('/admin/posts/:id/restore', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const p = await db.post.findFirst({ where: { id, author: { condoId: condo() } } });
    if (!p) throw notFound();
    if (!p.deletedAt) throw conflict('not_hidden', 'กระทู้นี้แสดงอยู่แล้ว');
    if (!(await hiddenByAdmin([id])).has(id)) throw conflict('deleted_by_author', 'เจ้าของกระทู้ลบเอง แอดมินกู้คืนให้ไม่ได้');
    await db.post.update({ where: { id }, data: { deletedAt: null } });
    await adminAudit(db, req, condo(), { action: 'admin.post_restore', targetType: 'post', targetId: id, after: { hidden: false }, reason });
    return { ok: true };
  });

  const commentOf = async (id: string) => {
    const c = await db.comment.findFirst({ where: { id, post: { author: { condoId: condo() } } } });
    if (!c) throw notFound();
    return c;
  };
  app.post('/admin/comments/:id/hide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const c = await commentOf(id);
    if (c.hiddenAt) throw conflict('already_hidden', 'ความคิดเห็นนี้ถูกซ่อนอยู่แล้ว');
    await db.comment.update({ where: { id }, data: { hiddenAt: new Date() } });
    await adminAudit(db, req, condo(), { action: 'admin.comment_hide', targetType: 'comment', targetId: id, after: { postId: c.postId, hidden: true }, reason });
    return { ok: true };
  });
  app.post('/admin/comments/:id/unhide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const c = await commentOf(id);
    if (!c.hiddenAt) throw conflict('not_hidden', 'ความคิดเห็นนี้แสดงอยู่แล้ว');
    await db.comment.update({ where: { id }, data: { hiddenAt: null } });
    await adminAudit(db, req, condo(), { action: 'admin.comment_unhide', targetType: 'comment', targetId: id, after: { postId: c.postId, hidden: false }, reason });
    return { ok: true };
  });

  // ───── services and bookings ─────

  app.get('/admin/services', async () => {
    const rows = await db.provider.findMany({
      where: { owner: { condoId: condo() } },
      include: { owner: person, packages: { select: { id: true, name: true, minutes: true, priceSatang: true } }, _count: { select: { bookings: true } } },
      orderBy: { name: 'asc' },
    });
    const open = await db.booking.groupBy({ by: ['providerId'], where: { providerId: { in: rows.map((p) => p.id) }, status: { in: ['pending', 'confirmed'] } }, _count: true });
    const openBy = new Map(open.map((r) => [r.providerId, r._count]));
    return rows.map((p) => ({ id: p.id, name: p.name, category: p.category, owner: p.owner, packages: p.packages, bookings: p._count.bookings, openBookings: openBy.get(p.id) ?? 0 }));
  });

  const bookingList = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    status: z.enum(['all', 'pending', 'confirmed', 'done', 'declined', 'cancelled']).default('all'),
  });
  app.get('/admin/bookings', async (req) => {
    const { page, status } = bookingList.parse(req.query);
    const where = { provider: { owner: { condoId: condo() } }, ...(status !== 'all' && { status }) };
    const [items, total] = await Promise.all([
      db.booking.findMany({ where, orderBy: { startAt: 'desc' }, ...paging(page),
        select: { id: true, number: true, startAt: true, minutes: true, priceSatang: true, packageName: true, status: true, createdAt: true,
          buyer: { select: { id: true, nickname: true } }, provider: { select: { id: true, name: true, owner: { select: { id: true, nickname: true } } } } } }),
      db.booking.count({ where }),
    ]);
    return { items, total, pageSize: PAGE_SIZE };
  });

  app.post('/admin/bookings/:id/cancel', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const b = await db.booking.findFirst({ where: { id, provider: { owner: { condoId: condo() } } }, include: { provider: true } });
    if (!b) throw notFound();
    const changed = await db.booking.updateMany({ where: { id, status: { in: ['pending', 'confirmed'] } }, data: { status: 'cancelled' } });
    if (!changed.count) throw conflict('bad_state', 'การจองนี้จบไปแล้ว ยกเลิกไม่ได้');
    await adminAudit(db, req, condo(), { action: 'admin.booking_cancel', targetType: 'booking', targetId: id, before: { status: b.status }, after: { status: 'cancelled' }, reason });
    const body = `การจอง #${b.number} ${b.packageName} ถูกยกเลิกโดยแอดมิน: ${reason}`;
    await notify(db, { userId: b.buyerId, kind: 'booking_update', title: 'แอดมินยกเลิกการจอง', body, href: '/svc/booking/' + b.id });
    await notify(db, { userId: b.provider.ownerId, kind: 'booking_update', title: 'แอดมินยกเลิกการจอง', body, href: '/svc/mine' });
    return { ok: true };
  });

  // ───── reviews ─────

  const reviewList = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    state: z.enum(['all', 'visible', 'hidden']).default('visible'),
    rating: z.coerce.number().int().min(0).max(5).default(0),
  });
  app.get('/admin/reviews', async (req) => {
    const { page, state, rating } = reviewList.parse(req.query);
    const where = {
      order: { condoId: condo() },
      ...(state === 'visible' && { hiddenAt: null }),
      ...(state === 'hidden' && { hiddenAt: { not: null } }),
      ...(rating > 0 && { rating }),
    };
    const [items, total] = await Promise.all([
      db.review.findMany({ where, orderBy: { createdAt: 'desc' }, ...paging(page),
        select: { id: true, rating: true, text: true, tags: true, photoUrls: true, reply: true, createdAt: true, hiddenAt: true,
          reviewer: { select: { id: true, nickname: true } }, shop: { select: { id: true, name: true } },
          order: { select: { id: true, number: true, listing: { select: { title: true } } } } } }),
      db.review.count({ where }),
    ]);
    return { items, total, pageSize: PAGE_SIZE };
  });

  const reviewOf = async (id: string) => {
    const r = await db.review.findFirst({ where: { id, order: { condoId: condo() } } });
    if (!r) throw notFound();
    return r;
  };
  app.post('/admin/reviews/:id/hide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const r = await reviewOf(id);
    if (r.hiddenAt) throw conflict('already_hidden', 'รีวิวนี้ถูกซ่อนอยู่แล้ว');
    await db.review.update({ where: { id }, data: { hiddenAt: new Date() } });
    await adminAudit(db, req, condo(), { action: 'admin.review_hide', targetType: 'review', targetId: id, after: { rating: r.rating, hidden: true }, reason });
    return { ok: true };
  });
  app.post('/admin/reviews/:id/unhide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const r = await reviewOf(id);
    if (!r.hiddenAt) throw conflict('not_hidden', 'รีวิวนี้แสดงอยู่แล้ว');
    await db.review.update({ where: { id }, data: { hiddenAt: null } });
    await adminAudit(db, req, condo(), { action: 'admin.review_unhide', targetType: 'review', targetId: id, after: { rating: r.rating, hidden: false }, reason });
    return { ok: true };
  });
};
