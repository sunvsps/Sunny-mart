import { randomUUID } from 'node:crypto';
import { listingBody, promptpaySchema, ZONES, type ListingDto, type Zone } from '@sunnymart/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { Prisma } from '../db.js';
import { audit } from '../lib/audit.js';
import { assertNotBanned } from '../lib/banned.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { orderInclude, toOrderDto } from '../lib/order-dto.js';
import { notify } from '../lib/notifications.js';

const include = { seller: { select: { id: true, nickname: true, room: true } } } satisfies Prisma.ListingInclude;
type Row = Prisma.ListingGetPayload<{ include: typeof include }>;

const toDto = (l: Row): ListingDto => ({
  id: l.id,
  kind: l.kind,
  title: l.title,
  description: l.description,
  category: l.category,
  priceSatang: l.priceSatang,
  qty: l.qty,
  photoUrls: l.photoUrls,
  pickup: l.pickup as Zone[],
  closeAt: l.closeAt?.toISOString() ?? null,
  deliverAt: l.deliverAt?.toISOString() ?? null,
  status: l.status,
  seller: l.seller,
  createdAt: l.createdAt.toISOString(),
});

/** UC-12 second-hand and UC-13 pre-order / ฝากหิ้ว one-off listings. */
export const listingRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app.deps;
  app.addHook('preHandler', app.authenticate);

  app.get('/listings', async (req) => {
    const { kind, q } = z.object({ kind: z.enum(['used', 'preorder']).optional(), q: z.string().trim().max(50).optional() }).parse(req.query);
    const rows = await db.listing.findMany({
      where: {
        condoId: req.user!.condoId,
        status: 'active',
        seller: { status: 'active' },
        ...(kind ? { kind } : {}),
        ...(q ? { title: { contains: q, mode: 'insensitive' } } : {}),
        OR: [{ closeAt: null }, { closeAt: { gt: new Date() } }],
      },
      include,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(toDto);
  });

  app.get('/listings/:id', async (req) => {
    const l = await db.listing.findFirst({ where: { id: (req.params as { id: string }).id, condoId: req.user!.condoId }, include });
    if (!l || (l.status === 'hidden' && l.sellerId !== req.user!.id)) throw notFound('ไม่พบประกาศนี้');
    return toDto(l);
  });

  app.get('/my/listings', async (req) => {
    const rows = await db.listing.findMany({ where: { sellerId: req.user!.id }, include, orderBy: { createdAt: 'desc' } });
    return rows.map(toDto);
  });

  app.post('/my/listings', async (req, reply) => {
    const body = listingBody.parse(req.body);
    const me = await db.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (!me.promptpayId) throw badRequest('no_promptpay', 'ตั้ง PromptPay ในร้านค้าของฉันก่อนลงขาย');
    if (body.kind === 'preorder' && !body.closeAt) throw badRequest('close_required', 'พรีออเดอร์ต้องมีวันปิดรับ');
    if (body.closeAt && body.closeAt <= new Date()) throw badRequest('past', 'เลือกเวลาปิดรับในอนาคต');
    if (body.closeAt && body.deliverAt && body.deliverAt <= body.closeAt) throw badRequest('invalid_delivery', 'เวลาส่งต้องหลังปิดรับ');
    assertNotBanned(body.confirmNotBanned, body.title, body.description);
    const { confirmNotBanned: _c, ...data } = body;
    const l = await db.listing.create({ data: { ...data, closeAt: data.closeAt ?? null, deliverAt: data.deliverAt ?? null, condoId: me.condoId, sellerId: me.id }, include });
    await audit(db, { condoId: me.condoId, actorId: me.id, action: 'listing.create', targetType: 'listing', targetId: l.id, after: { title: l.title, kind: l.kind }, ip: req.ip });
    reply.status(201);
    return toDto(l);
  });

  app.post('/my/listings/:id/close', async (req) => {
    const { id } = req.params as { id: string };
    const res = await db.listing.updateMany({ where: { id, sellerId: req.user!.id, status: 'active' }, data: { status: 'closed' } });
    if (!res.count) throw notFound('ไม่พบประกาศนี้');
    await audit(db, { condoId: req.user!.condoId, actorId: req.user!.id, action: 'listing.close', targetType: 'listing', targetId: id, ip: req.ip });
    return { ok: true };
  });

  app.post('/listings/:id/order', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { qty, zone, note } = z.object({ qty: z.number().int().min(1).max(99), zone: z.enum(ZONES), note: z.string().trim().max(200).nullish() }).parse(req.body);
    const l = await db.listing.findFirst({ where: { id, condoId: req.user!.condoId }, include: { seller: true } });
    if (!l || l.status !== 'active' || l.seller.status !== 'active') throw notFound('ประกาศนี้ปิดแล้ว');
    if (l.sellerId === req.user!.id) throw badRequest('own_listing', 'สั่งของตัวเองไม่ได้');
    if (l.closeAt && l.closeAt <= new Date()) throw conflict('closed', 'ปิดรับแล้ว');
    if (l.qty < qty) throw conflict('out_of_stock', `เหลือ ${l.qty} ชิ้น`);
    if (!l.pickup.includes(zone)) throw badRequest('zone_unavailable', 'ผู้ขายไม่ส่งที่จุดนี้');
    const total = l.priceSatang * qty;
    const order = await db.order.create({
      data: {
        condoId: l.condoId,
        buyerId: req.user!.id,
        checkoutId: randomUUID(),
        listingId: l.id,
        zone,
        note: note ?? null,
        subtotalSatang: total,
        totalSatang: total,
        items: { create: [{ name: l.title, qty, unitPriceSatang: l.priceSatang }] },
      },
      include: orderInclude,
    });
    await audit(db, { condoId: l.condoId, actorId: req.user!.id, action: 'order.create', targetType: 'order', targetId: order.id, after: { listingId: l.id, totalSatang: total }, ip: req.ip });
    await notify(db, { userId: l.sellerId, kind: 'order_new', title: 'ออเดอร์มาแล้ว', body: `มีออเดอร์ใหม่จากห้อง ${req.user!.room}`, href: `/order/${order.id}` });
    reply.status(201);
    return toOrderDto(order, 'buyer');
  });

  /** PromptPay for listings, set on the "ฉัน" page. */
  app.put('/me/promptpay', async (req) => {
    const { promptpayId } = z.object({ promptpayId: promptpaySchema }).parse(req.body);
    await db.user.update({ where: { id: req.user!.id }, data: { promptpayId } });
    return { promptpayId };
  });
};
