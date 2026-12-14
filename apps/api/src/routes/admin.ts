import { bangkokStartOfDay, maskPhone } from '@sunnymart/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { audit } from '../lib/audit.js';
import { forbidden, notFound } from '../lib/errors.js';
import { MIME_BY_EXT } from '../lib/storage.js';
import { metrics } from '../lib/metrics.js';
import { notify } from '../lib/notifications.js';

const reasonSchema = z.object({ reason: z.string().trim().min(3, 'กรุณาบอกเหตุผล (จะถูกบันทึกไว้)').max(200) });

/** Admin (Sunny / นิติ). Every sensitive read is written to the audit log with a reason. */
export const adminRoutes: FastifyPluginAsync = async (app) => {
  const { db, cipher, storage } = app.deps;
  app.addHook('preHandler', app.authenticate);
  app.addHook('preHandler', async (req) => {
    if (req.user!.role !== 'admin') throw forbidden('admin_only', 'เฉพาะแอดมิน');
  });
  const condo = (req: { user?: { condoId: string } }) => req.user!.condoId;

  /** "สุขภาพระบบวันนี้" */
  app.get('/admin/health', async (req) => {
    const since = bangkokStartOfDay();
    const condoId = condo(req);
    const [ordersToday, openShops, slipsWaiting, openReports, otpToday, otpUsed, newUsers] = await Promise.all([
      db.order.count({ where: { condoId, placedAt: { gte: since } } }),
      db.shop.count({ where: { condoId, status: { not: 'paused' } } }),
      db.payment.count({ where: { status: 'slip_uploaded', order: { condoId } } }),
      db.report.count({ where: { status: { in: ['open', 'reviewing'] } } }),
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

  app.get('/admin/reports', async (req) => {
    const { status } = z.object({ status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']).optional() }).parse(req.query);
    const rows = await db.report.findMany({
      where: { reporter: { condoId: condo(req) }, ...(status ? { status } : { status: { in: ['open', 'reviewing'] } }) },
      include: {
        reporter: { select: { id: true, nickname: true, room: true } },
        order: { select: { id: true, number: true, buyerId: true, shop: { select: { name: true, ownerId: true } }, listing: { select: { sellerId: true } } } },
        listing: { select: { id: true, title: true, status: true, sellerId: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows;
  });

  app.patch('/admin/reports/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = z.object({ status: z.enum(['reviewing', 'resolved', 'dismissed']), result: z.string().trim().max(500).nullish() }).parse(req.body);
    const before = await db.report.findUnique({ where: { id } });
    if (!before) throw notFound();
    const r = await db.report.update({
      where: { id },
      data: { status: body.status, result: body.result ?? null, resolvedAt: body.status === 'reviewing' ? null : new Date() },
    });
    await audit(db, { condoId: condo(req), actorId: req.user!.id, action: 'admin.report_update', targetType: 'report', targetId: id, before: { status: before.status }, after: { status: r.status, result: r.result }, ip: req.ip });
    await notify(db, { userId: r.reporterId, kind: 'report_update', title: 'อัปเดตเรื่องร้องเรียน', body: 'สถานะเรื่องของคุณถูกอัปเดตแล้ว', href: '/me' });
    return r;
  });

  app.get('/admin/users', async (req) => {
    const { q } = z.object({ q: z.string().trim().max(30).optional() }).parse(req.query);
    const rows = await db.user.findMany({
      where: { condoId: condo(req), ...(q ? { OR: [{ nickname: { contains: q, mode: 'insensitive' } }, { room: { contains: q, mode: 'insensitive' } }, { phoneLast4: q }] } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { shops: { select: { id: true, name: true } } },
    });
    return rows.map((u) => ({
      id: u.id,
      nickname: u.nickname,
      room: u.room,
      building: u.building,
      status: u.status,
      role: u.role,
      phoneMasked: maskPhone(u.phoneLast4),
      unpaidStrikes: u.unpaidStrikes,
      shops: u.shops,
      createdAt: u.createdAt.toISOString(),
    }));
  });

  app.post('/admin/users/:id/status', async (req) => {
    const { id } = req.params as { id: string };
    const { status, reason } = z.object({ status: z.enum(['active', 'suspended']), reason: z.string().trim().min(3).max(200) }).parse(req.body);
    const u = await db.user.findFirst({ where: { id, condoId: condo(req) } });
    if (!u) throw notFound();
    if (u.id === req.user!.id) throw forbidden('self', 'พักบัญชีตัวเองไม่ได้');
    await db.user.update({ where: { id }, data: { status, ...(status === 'active' ? { unpaidStrikes: 0 } : {}) } });
    if (status === 'suspended') await db.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(db, { condoId: condo(req), actorId: req.user!.id, action: status === 'suspended' ? 'admin.user_suspend' : 'admin.user_unsuspend', targetType: 'user', targetId: id, before: { status: u.status }, after: { status }, reason, ip: req.ip });
    return { ok: true };
  });

  /** Full phone number, admin only. Always logged with who / when / why. */
  app.post('/admin/users/:id/reveal-phone', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const u = await db.user.findFirst({ where: { id, condoId: condo(req) } });
    if (!u) throw notFound();
    await audit(db, { condoId: condo(req), actorId: req.user!.id, action: 'admin.view_phone', targetType: 'user', targetId: id, reason, ip: req.ip });
    const e164 = cipher.decrypt(u.phoneEnc);
    return { phone: `0${e164.slice(3)}` };
  });

  /** Slip image, admin only. Reason goes in the query so an <img> can load it; logged every time. */
  app.get('/admin/orders/:id/slip', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.query);
    const o = await db.order.findFirst({ where: { id, condoId: condo(req) }, include: { payment: true } });
    if (!o?.payment?.slipKeyEnc) throw notFound('ไม่มีสลิป');
    await audit(db, { condoId: condo(req), actorId: req.user!.id, action: 'admin.view_slip', targetType: 'order', targetId: id, reason, ip: req.ip });
    const [key, ext] = cipher.decrypt(o.payment.slipKeyEnc).split('|');
    const raw = await storage.get(key!);
    if (!raw) throw notFound('ไม่พบไฟล์สลิป');
    return reply.header('content-type', MIME_BY_EXT[ext ?? 'jpg'] ?? 'image/jpeg').header('cache-control', 'no-store').send(cipher.decryptBytes(raw));
  });

  app.post('/admin/listings/:id/hide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const l = await db.listing.findFirst({ where: { id, condoId: condo(req) } });
    if (!l) throw notFound();
    await db.listing.update({ where: { id }, data: { status: 'hidden' } });
    await audit(db, { condoId: condo(req), actorId: req.user!.id, action: 'admin.listing_hide', targetType: 'listing', targetId: id, before: { status: l.status }, after: { status: 'hidden' }, reason, ip: req.ip });
    return { ok: true };
  });

  app.post('/admin/menu/:id/hide', async (req) => {
    const { id } = req.params as { id: string };
    const { reason } = reasonSchema.parse(req.body);
    const m = await db.menuItem.findFirst({ where: { id, shop: { condoId: condo(req) } } });
    if (!m) throw notFound();
    await db.menuItem.update({ where: { id }, data: { archivedAt: new Date() } });
    await audit(db, { condoId: condo(req), actorId: req.user!.id, action: 'admin.menu_hide', targetType: 'menu_item', targetId: id, reason, ip: req.ip });
    return { ok: true };
  });

  /** GP is 0% during the trial (decision #6); kept per shop for phase 2. */
  app.post('/admin/shops/:id/gp', async (req) => {
    const { id } = req.params as { id: string };
    const { gpBps, reason } = z.object({ gpBps: z.number().int().min(0).max(1000), reason: z.string().trim().min(3).max(200) }).parse(req.body);
    const s = await db.shop.findFirst({ where: { id, condoId: condo(req) } });
    if (!s) throw notFound();
    await db.shop.update({ where: { id }, data: { gpBps } });
    await audit(db, { condoId: condo(req), actorId: req.user!.id, action: 'admin.set_gp', targetType: 'shop', targetId: id, before: { gpBps: s.gpBps }, after: { gpBps }, reason, ip: req.ip });
    return { ok: true };
  });

  app.get('/admin/audit', async (req) => {
    const { page, pageSize, action } = z
      .object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50), action: z.string().max(50).optional() })
      .parse(req.query);
    const where = { condoId: condo(req), ...(action ? { action: { startsWith: action } } : {}) };
    const [rows, total] = await Promise.all([
      db.auditLog.findMany({ where, include: { actor: { select: { nickname: true, room: true } } }, orderBy: { at: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      db.auditLog.count({ where }),
    ]);
    return {
      items: rows.map((r) => ({ ...r, id: r.id.toString(), at: r.at.toISOString(), actor: r.actor ? `${r.actor.nickname} (${r.actor.room})` : 'ระบบ' })),
      page,
      pageSize,
      total,
    };
  });
};
