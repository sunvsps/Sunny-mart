import { randomUUID } from 'node:crypto';
import { listingBatchBody, listingBody, promptpaySchema, ZONES, type ListingDto, type Zone } from '@sunnymart/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { Prisma } from '../db.js';
import { audit } from '../lib/audit.js';
import { assertNotBanned } from '../lib/banned.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { requirePhoneVerified } from '../lib/verified.js';
import { orderInclude, toOrderDto } from '../lib/order-dto.js';
import { notify } from '../lib/notifications.js';
import { verifiedBy } from '../lib/verified.js';

const include = { seller: { select: { id: true, nickname: true, phoneHash: true, emailVerifiedAt: true } }, _count: { select: { favorites: true } } } satisfies Prisma.ListingInclude;
type Row = Prisma.ListingGetPayload<{ include: typeof include }>;

const toDto = (l: Row, isFavorited = false): ListingDto => ({
  id: l.id,
  kind: l.kind,
  title: l.title,
  description: l.description,
  category: l.category,
  condition: l.condition as ListingDto['condition'],
  priceSatang: l.priceSatang,
  qty: l.qty,
  photoUrls: l.photoUrls,
  pickup: l.pickup as Zone[],
  closeAt: l.closeAt?.toISOString() ?? null,
  deliverAt: l.deliverAt?.toISOString() ?? null,
  status: l.status,
  interestCount: l._count.favorites,
  isFavorited,
  seller: { id: l.seller.id, nickname: l.seller.nickname, verified: verifiedBy(l.seller) },
  createdAt: l.createdAt.toISOString(),
});

/** UC-12 second-hand and UC-13 pre-order / ฝากหิ้ว one-off listings. */
export const listingRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app.deps;
  app.addHook('preHandler', async (req) => {
    if (req.method === 'GET' && ['/listings', '/listings/:id', '/listings/by-code/:code'].includes(req.routeOptions.url ?? '')) await app.browseAuthenticate(req);
    else await app.authenticate(req);
  });
  const withFavoriteState = async (rows: Row[], userId: string) => {
    if (!rows.length) return [];
    const favorites = await db.listingFavorite.findMany({
      where: { userId, listingId: { in: rows.map((row) => row.id) } },
      select: { listingId: true },
    });
    const favoriteIds = new Set(favorites.map((favorite) => favorite.listingId));
    return rows.map((row) => toDto(row, favoriteIds.has(row.id)));
  };

  app.get('/listings', async (req) => {
    const { kind, q } = z.object({ kind: z.enum(['used', 'preorder']).optional(), q: z.string().trim().max(50).optional() }).parse(req.query);
    const rows = await db.listing.findMany({
      where: {
        condoId: req.user?.condoId ?? app.deps.env.DEFAULT_CONDO_ID,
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
    return req.user ? withFavoriteState(rows, req.user.id) : rows.map((row) => toDto(row));
  });

  /** Short share link: the first 8 hex characters of a listing's id → the full id. */
  app.get('/listings/by-code/:code', async (req) => {
    const { code } = z.object({ code: z.string().regex(/^[0-9a-f]{8}$/i) }).parse(req.params);
    const condoId = req.user?.condoId ?? app.deps.env.DEFAULT_CONDO_ID;
    const rows = await db.$queryRaw<{ id: string }[]>`
      SELECT id::text AS id FROM listings WHERE condo_id = ${condoId}::uuid AND id::text LIKE ${`${code.toLowerCase()}%`} LIMIT 2`;
    // Two listings sharing a prefix is very unlikely, but never send the buyer to the wrong one.
    if (rows.length !== 1) throw notFound('ไม่พบประกาศนี้');
    return { id: rows[0]!.id };
  });

  app.get('/listings/:id', async (req) => {
    const l = await db.listing.findFirst({ where: { id: (req.params as { id: string }).id, condoId: req.user?.condoId ?? app.deps.env.DEFAULT_CONDO_ID, ...(!req.user ? { status: 'active' as const, seller: { status: 'active' as const } } : {}) }, include });
    if (!l || (l.status === 'hidden' && l.sellerId !== req.user?.id)) throw notFound('ไม่พบประกาศนี้');
    const favorite = req.user ? await db.listingFavorite.findUnique({ where: { listingId_userId: { listingId: l.id, userId: req.user.id } }, select: { listingId: true } }) : null;
    const talk = req.user && l.sellerId !== req.user.id ? await db.conversation.findUnique({ where: { kind_subjectId_buyerId: { kind: 'market', subjectId: l.id, buyerId: req.user.id } }, select: { agreedPriceSatang: true } }) : null;
    const mine = talk?.agreedPriceSatang;
    return { ...toDto(l, !!favorite), myPriceSatang: mine != null && mine !== l.priceSatang ? mine : null };
  });

  app.get('/my/listings', async (req) => {
    const rows = await db.listing.findMany({ where: { sellerId: req.user!.id, status: { notIn: ['closed', 'hidden'] } }, include, orderBy: { createdAt: 'desc' } });
    return withFavoriteState(rows, req.user!.id);
  });

  app.get('/my/favorites', async (req) => {
    const rows = await db.listing.findMany({
      where: {
        condoId: req.user!.condoId,
        status: 'active',
        seller: { status: 'active' },
        favorites: { some: { userId: req.user!.id } },
        OR: [{ closeAt: null }, { closeAt: { gt: new Date() } }],
      },
      include,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => toDto(row, true));
  });

  app.put('/listings/:id/favorite', async (req) => {
    const { id } = req.params as { id: string };
    const listing = await db.listing.findFirst({ where: { id, condoId: req.user!.condoId, status: 'active' } });
    if (!listing) throw notFound('ไม่พบประกาศนี้');
    if (listing.sellerId === req.user!.id) throw badRequest('own_listing', 'บันทึกสินค้าของตัวเองไม่ได้');
    await db.listingFavorite.upsert({
      where: { listingId_userId: { listingId: id, userId: req.user!.id } },
      create: { listingId: id, userId: req.user!.id },
      update: {},
    });
    const interestCount = await db.listingFavorite.count({ where: { listingId: id } });
    return { isFavorited: true, interestCount };
  });

  app.delete('/listings/:id/favorite', async (req) => {
    const { id } = req.params as { id: string };
    const listing = await db.listing.findFirst({ where: { id, condoId: req.user!.condoId } });
    if (!listing) throw notFound('ไม่พบประกาศนี้');
    await db.listingFavorite.deleteMany({ where: { listingId: id, userId: req.user!.id } });
    const interestCount = await db.listingFavorite.count({ where: { listingId: id } });
    return { isFavorited: false, interestCount };
  });

  app.delete('/my/listings/:id', async (req) => {
    const { id } = req.params as { id: string };
    const listing = await db.listing.findFirst({ where: { id, sellerId: req.user!.id } });
    if (!listing) throw notFound('ไม่พบประกาศนี้');
    await db.listing.update({ where: { id }, data: { status: 'hidden' } });
    await audit(db, { condoId: req.user!.condoId, actorId: req.user!.id, action: 'listing.delete', targetType: 'listing', targetId: id, before: { title: listing.title, status: listing.status }, after: { status: 'hidden' }, ip: req.ip });
    return { ok: true };
  });

  app.post('/my/listings', async (req, reply) => {
    requirePhoneVerified(app.deps.env, req.user!);
    const body = listingBody.parse(req.body);
    const me = await db.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (body.kind === 'preorder' && !body.closeAt) throw badRequest('close_required', 'พรีออเดอร์ต้องมีวันปิดรับ');
    if (body.closeAt && body.closeAt <= new Date()) throw badRequest('past', 'เลือกเวลาปิดรับในอนาคต');
    if (body.closeAt && body.deliverAt && body.deliverAt <= body.closeAt) throw badRequest('invalid_delivery', 'เวลาส่งต้องหลังปิดรับ');
    assertNotBanned(body.confirmNotBanned, body.title, body.description);
    const { confirmNotBanned: _c, ...data } = body;
    const l = await db.listing.create({ data: { ...data, condition: data.condition ?? null, closeAt: data.closeAt ?? null, deliverAt: data.deliverAt ?? null, condoId: me.condoId, sellerId: me.id }, include });
    await audit(db, { condoId: me.condoId, actorId: me.id, action: 'listing.create', targetType: 'listing', targetId: l.id, after: { title: l.title, kind: l.kind }, ip: req.ip });
    reply.status(201);
    return toDto(l);
  });

  /** Create a seller's batch as separate listings, atomically. */
  app.post('/my/listings/batch', async (req, reply) => {
    requirePhoneVerified(app.deps.env, req.user!);
    const { listings } = listingBatchBody.parse(req.body);
    const me = await db.user.findUniqueOrThrow({ where: { id: req.user!.id } });

    for (const body of listings) {
      if (body.kind === 'preorder' && !body.closeAt) throw badRequest('close_required', `“${body.title}” ต้องกำหนดวันปิดรับ`);
      if (body.closeAt && body.closeAt <= new Date()) throw badRequest('past', `เวลาปิดรับของ “${body.title}” ต้องเป็นเวลาในอนาคต`);
      if (body.closeAt && body.deliverAt && body.deliverAt <= body.closeAt) throw badRequest('invalid_delivery', `เวลาส่งของ “${body.title}” ต้องหลังเวลาปิดรับ`);
      if (body.kind === 'used' && !body.condition) throw badRequest('condition_required', `กรุณาระบุสภาพของ “${body.title}”`);
      assertNotBanned(body.confirmNotBanned, body.title, body.description);
    }

    const created = await db.$transaction(async (tx) => {
      const rows: Row[] = [];
      for (const body of listings) {
        const { confirmNotBanned: _confirmed, ...data } = body;
        const row = await tx.listing.create({
          data: { ...data, condition: data.condition ?? null, closeAt: data.closeAt ?? null, deliverAt: data.deliverAt ?? null, condoId: me.condoId, sellerId: me.id },
          include,
        });
        await audit(tx, { condoId: me.condoId, actorId: me.id, action: 'listing.create', targetType: 'listing', targetId: row.id, after: { title: row.title, kind: row.kind, batchSize: listings.length }, ip: req.ip });
        rows.push(row);
      }
      return rows;
    });
    reply.status(201);
    return { listings: created.map((row) => toDto(row)) };
  });

  app.put('/my/listings/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = listingBody.parse(req.body);
    const existing = await db.listing.findFirst({ where: { id, sellerId: req.user!.id } });
    if (!existing || existing.status !== 'active') throw notFound('ไม่พบประกาศที่ยังแก้ไขได้');
    const openOrders = await db.order.count({ where: { listingId: id, status: { in: ['pending', 'accepted', 'dropped'] } } });
    if (openOrders) throw conflict('listing_has_orders', 'แก้ประกาศไม่ได้ระหว่างมีออเดอร์ที่กำลังดำเนินการ');
    const me = await db.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (body.kind === 'preorder' && !body.closeAt) throw badRequest('close_required', 'พรีออเดอร์ต้องมีวันปิดรับ');
    if (body.closeAt && body.closeAt <= new Date()) throw badRequest('past', 'เลือกเวลาปิดรับในอนาคต');
    if (body.closeAt && body.deliverAt && body.deliverAt <= body.closeAt) throw badRequest('invalid_delivery', 'เวลาส่งต้องหลังปิดรับ');
    if (body.kind === 'used' && !body.condition) throw badRequest('condition_required', 'กรุณาระบุสภาพสินค้า');
    assertNotBanned(body.confirmNotBanned, body.title, body.description);
    const { confirmNotBanned: _confirmed, ...data } = body;
    const updated = await db.$transaction(async (tx) => {
      const row = await tx.listing.update({
        where: { id },
        data: { ...data, condition: data.condition ?? null, closeAt: data.closeAt ?? null, deliverAt: data.deliverAt ?? null },
        include,
      });
      await audit(tx, { condoId: me.condoId, actorId: me.id, action: 'listing.update', targetType: 'listing', targetId: id, before: { title: existing.title, priceSatang: existing.priceSatang, qty: existing.qty }, after: { title: row.title, priceSatang: row.priceSatang, qty: row.qty }, ip: req.ip });
      return row;
    });
    return toDto(updated);
  });

  app.put('/my/listings/:id/status', async (req) => {
    const { id } = req.params as { id: string };
    const { status } = z.object({ status: z.enum(['active', 'pending', 'sold']) }).parse(req.body);
    const listing = await db.listing.findFirst({ where: { id, sellerId: req.user!.id } });
    if (!listing) throw notFound('ไม่พบประกาศนี้');
    if (status === 'active' && listing.qty < 1) throw conflict('out_of_stock', 'สินค้าไม่มีจำนวนคงเหลือ กรุณาแก้จำนวนก่อนเปิดขาย');
    const updated = await db.listing.update({ where: { id }, data: { status } });
    await audit(db, { condoId: req.user!.condoId, actorId: req.user!.id, action: 'listing.status', targetType: 'listing', targetId: id, before: { status: listing.status }, after: { status }, ip: req.ip });
    return { status: updated.status };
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
    // A price agreed in chat (seller's offer, or the buyer's offer the seller accepted) wins.
    const talk = await db.conversation.findUnique({ where: { kind_subjectId_buyerId: { kind: 'market', subjectId: l.id, buyerId: req.user!.id } } });
    const unit = talk?.agreedPriceSatang ?? l.priceSatang;
    const total = unit * qty;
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
        items: { create: [{ name: l.title, qty, unitPriceSatang: unit }] },
      },
      include: orderInclude,
    });
    await audit(db, { condoId: l.condoId, actorId: req.user!.id, action: 'order.create', targetType: 'order', targetId: order.id, after: { listingId: l.id, totalSatang: total }, ip: req.ip });
    await notify(db, { userId: l.sellerId, kind: 'order_new', title: `มีคนสั่งซื้อ ${l.title}`, body: `${qty} ชิ้น · ฿${(total / 100).toLocaleString('th-TH')} · ห้อง ${req.user!.room}`, href: `/order/${order.id}` });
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
