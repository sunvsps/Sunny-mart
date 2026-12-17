import { verifiedBy } from '../lib/verified.js';
import {
  menuItemBody,
  roundBody,
  shopUpsertBody,
  type MyShopDto,
  type OptionGroupInput,
} from '@sunnymart/shared';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Prisma } from '../db.js';
import { audit } from '../lib/audit.js';
import { notify } from '../lib/notifications.js';
import { assertNotBanned } from '../lib/banned.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { requirePhoneVerified } from '../lib/verified.js';
import {
  effectiveStatus,
  menuInclude,
  roundInclude,
  roundOrderedCounts,
  shopCardInclude,
  shopRatings,
  toMenuItemDto,
  toRoundDto,
  toShopCard,
} from '../lib/shop.js';

const FINAL = ['completed', 'cancelled', 'rejected'] as const;
/** Sample photo for menus imported from an OpenChat post (decision #12). */
export const SAMPLE_MENU_PHOTO = '/files/sample/menu.svg';

const optionGroupsCreate = (groups: OptionGroupInput[]) => ({
  create: groups.map((g, gi) => ({
    name: g.name,
    required: g.required,
    multi: g.multi,
    sortOrder: gi,
    options: { create: g.options.map((o, oi) => ({ name: o.name, extraPriceSatang: o.extraSatang, sortOrder: oi })) },
  })),
});

export const myShopRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app.deps;
  app.addHook('preHandler', app.authenticate);

  async function myShop(req: FastifyRequest) {
    const shop = await db.shop.findFirst({ where: { ownerId: req.user!.id } });
    if (!shop) throw notFound('ยังไม่ได้เปิดร้าน');
    return shop;
  }

  async function modeLock(shopId: string) {
    const pendingOrders = await db.order.count({
      where: { shopId, roundId: { not: null }, status: { notIn: [...FINAL] }, round: { status: { not: 'done' } } },
    });
    return { locked: pendingOrders > 0, pendingOrders };
  }

  async function loadMyShop(req: FastifyRequest): Promise<MyShopDto> {
    const base = await myShop(req);
    const shop = await db.shop.findUniqueOrThrow({
      where: { id: base.id },
      include: {
        ...shopCardInclude,
        menuItems: { where: { archivedAt: null }, include: menuInclude, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        reviews: { where: { hiddenAt: null }, orderBy: { createdAt: 'desc' }, take: 20, include: { reviewer: { select: { nickname: true } } } },
      },
    });
    const rounds = await db.round.findMany({
      where: { shopId: shop.id, status: { not: 'done' } },
      include: roundInclude,
      orderBy: { cutAt: 'asc' },
    });
    const roundDtos = await Promise.all(rounds.map(async (r) => toRoundDto(r, await roundOrderedCounts(db, r.id))));
    const ratings = await shopRatings(db, [shop.id]);
    return {
      ...toShopCard(shop, ratings.get(shop.id) ?? null),
      status: effectiveStatus(shop),
      hours: (shop.hours as MyShopDto['hours']) ?? null,
      busyUntil: shop.busyUntil?.toISOString() ?? null,
      payFirst: shop.payFirst,
      ownerVerified: verifiedBy(req.user!),
      bio: shop.bio,
      menu: shop.menuItems.map((m) => toMenuItemDto(m)),
      reviews: shop.reviews.map((r) => ({
        rating: r.rating,
        text: r.text,
        reply: r.reply,
        photoUrls: r.photoUrls,
        createdAt: r.createdAt.toISOString(),
        reviewer: r.reviewer.nickname,
      })),
      promptpayId: shop.promptpayId,
      promptpayName: shop.promptpayName,
      paymentMethod: shop.paymentMethod === 'bank' ? 'bank' : 'promptpay',
      bankName: shop.bankName,
      bankAccountName: shop.bankAccountName,
      bankAccountNo: shop.bankAccountNo,
      gpBps: shop.gpBps,
      suspended: shop.suspendedAt ? { at: shop.suspendedAt.toISOString(), reason: shop.suspendReason } : null,
      rounds: roundDtos,
      modeLock: await modeLock(shop.id),
    };
  }

  // ───── shop ─────

  app.get('/my/shop', loadMyShop);

  /** UC-03: open a shop instantly, no admin approval. */
  app.post('/my/shop', async (req, reply) => {
    requirePhoneVerified(app.deps.env, req.user!);
    const body = shopUpsertBody.parse(req.body);
    // ตลาดลูกบ้าน rule: a shop needs both a (small, cropped) photo and a name.
    if (!body.photoUrl) throw badRequest('photo_required', 'ใส่รูปร้านก่อนเปิดร้าน');
    const existing = await db.shop.findFirst({ where: { ownerId: req.user!.id } });
    if (existing) throw conflict('shop_exists', 'คุณมีร้านอยู่แล้ว');
    const shop = await db.shop.create({
      data: { ...body, hours: body.hours ?? Prisma.DbNull, condoId: req.user!.condoId, ownerId: req.user!.id, status: 'open' },
    });
    await audit(db, { condoId: shop.condoId, actorId: req.user!.id, action: 'shop.create', targetType: 'shop', targetId: shop.id, after: { name: shop.name }, ip: req.ip });
    reply.status(201);
    return loadMyShop(req);
  });

  app.patch('/my/shop', async (req) => {
    const shop = await myShop(req);
    const body = shopUpsertBody.partial().parse(req.body);
    const hoursChanged = body.hours !== undefined && JSON.stringify(body.hours) !== JSON.stringify(shop.hours);
    await db.shop.update({
      where: { id: shop.id },
      data: {
        ...body,
        hours: body.hours === null ? Prisma.DbNull : body.hours,
        ...(hoursChanged ? { availabilityMode: 'schedule', status: 'open', busyUntil: null } : {}),
      },
    });
    return loadMyShop(req);
  });

  /** Switch to a manual state, or return to opening-hour scheduling. */
  app.post('/my/shop/status', async (req) => {
    const shop = await myShop(req);
    const { status } = z.object({ status: z.enum(['open', 'busy', 'paused', 'schedule']) }).parse(req.body);
    if (shop.suspendedAt && status !== 'paused') throw forbidden('shop_suspended', 'ร้านนี้ถูกแอดมินระงับชั่วคราว เปิดร้านไม่ได้จนกว่าแอดมินจะปลดระงับ');
    const scheduled = status === 'schedule';
    await db.shop.update({
      where: { id: shop.id },
      data: {
        availabilityMode: scheduled ? 'schedule' : status === 'busy' ? shop.availabilityMode : 'manual',
        status: scheduled ? 'open' : status,
        busyUntil: status === 'busy' ? new Date(Date.now() + 15 * 60_000) : null,
      },
    });
    return loadMyShop(req);
  });

  /** One mode at a time; going back to normal is locked while a round still has orders (decision #9). */
  app.post('/my/shop/mode', async (req) => {
    const shop = await myShop(req);
    const { mode } = z.object({ mode: z.enum(['now', 'round']) }).parse(req.body);
    if (mode === shop.mode) return loadMyShop(req);
    if (mode === 'now') {
      const lock = await modeLock(shop.id);
      if (lock.locked) throw conflict('mode_locked', `รอบส่งนี้ยังค้าง ${lock.pendingOrders} ออเดอร์ ปิดรอบให้เสร็จก่อนเปิดร้านปกติ`);
      // Empty rounds are simply closed out.
      await db.round.updateMany({ where: { shopId: shop.id, status: { not: 'done' } }, data: { status: 'done' } });
    }
    await db.shop.update({ where: { id: shop.id }, data: { mode } });
    await audit(db, { condoId: shop.condoId, actorId: req.user!.id, action: 'shop.mode_change', targetType: 'shop', targetId: shop.id, before: { mode: shop.mode }, after: { mode }, ip: req.ip });
    return loadMyShop(req);
  });

  // ───── menu (UC-15, UC-15b, UC-15c) ─────

  app.post('/my/shop/menu', async (req, reply) => {
    const shop = await myShop(req);
    const body = menuItemBody.parse(req.body);
    const hits = assertNotBanned(body.confirmNotBanned, body.name, body.description);
    const count = await db.menuItem.count({ where: { shopId: shop.id } });
    const item = await db.menuItem.create({
      data: {
        shopId: shop.id,
        name: body.name,
        description: body.description ?? null,
        section: body.section ?? null,
        priceSatang: body.priceSatang,
        photoUrl: body.photoUrl,
        recommended: body.recommended,
        sortOrder: count,
        optionGroups: optionGroupsCreate(body.optionGroups),
      },
      include: menuInclude,
    });
    await audit(db, {
      condoId: shop.condoId,
      actorId: req.user!.id,
      action: 'menu.create',
      targetType: 'menu_item',
      targetId: item.id,
      after: { name: item.name, priceSatang: item.priceSatang, bannedWarningConfirmed: hits.length > 0 || !!body.confirmNotBanned },
      ip: req.ip,
    });
    reply.status(201);
    return toMenuItemDto(item);
  });

  app.put('/my/shop/menu/:id', async (req) => {
    const shop = await myShop(req);
    const { id } = req.params as { id: string };
    const body = menuItemBody.parse(req.body);
    assertNotBanned(body.confirmNotBanned, body.name, body.description);
    const existing = await db.menuItem.findFirst({ where: { id, shopId: shop.id, archivedAt: null } });
    if (!existing) throw notFound('ไม่พบเมนูนี้');
    const item = await db.$transaction(async (tx) => {
      await tx.optionGroup.deleteMany({ where: { itemId: id } });
      return tx.menuItem.update({
        where: { id },
        data: {
          name: body.name,
          description: body.description ?? null,
          section: body.section ?? null,
          priceSatang: body.priceSatang,
          photoUrl: body.photoUrl,
          recommended: body.recommended,
          optionGroups: optionGroupsCreate(body.optionGroups),
        },
        include: menuInclude,
      });
    });
    return toMenuItemDto(item);
  });

  app.delete('/my/shop/menu/:id', async (req, reply) => {
    const shop = await myShop(req);
    const { id } = req.params as { id: string };
    const res = await db.menuItem.updateMany({ where: { id, shopId: shop.id }, data: { archivedAt: new Date() } });
    if (!res.count) throw notFound('ไม่พบเมนูนี้');
    await audit(db, { condoId: shop.condoId, actorId: req.user!.id, action: 'menu.delete', targetType: 'menu_item', targetId: id, ip: req.ip });
    return reply.status(204).send();
  });

  app.post('/my/shop/menu/:id/sold-out', async (req) => {
    const shop = await myShop(req);
    const { id } = req.params as { id: string };
    const { soldOut } = z.object({ soldOut: z.enum(['no', 'today', 'indefinite']) }).parse(req.body);
    const res = await db.menuItem.updateMany({
      where: { id, shopId: shop.id },
      data: { soldOut, soldOutAt: soldOut === 'no' ? null : new Date() },
    });
    if (!res.count) throw notFound('ไม่พบเมนูนี้');
    return { ok: true };
  });

  /** UC-15c: bulk-create menus parsed from an OpenChat post; they use a sample photo for now. */
  app.post('/my/shop/menu/import', async (req) => {
    const shop = await myShop(req);
    const { items, confirmNotBanned } = z
      .object({
        items: z.array(z.object({ name: z.string().trim().min(1).max(60), priceSatang: z.number().int().min(0) })).min(1).max(50),
        confirmNotBanned: z.boolean().optional(),
      })
      .parse(req.body);
    assertNotBanned(confirmNotBanned, ...items.map((i) => i.name));
    const count = await db.menuItem.count({ where: { shopId: shop.id } });
    await db.menuItem.createMany({
      data: items.map((i, idx) => ({ shopId: shop.id, name: i.name, priceSatang: i.priceSatang, photoUrl: SAMPLE_MENU_PHOTO, sortOrder: count + idx })),
    });
    await audit(db, { condoId: shop.condoId, actorId: req.user!.id, action: 'menu.import', targetType: 'shop', targetId: shop.id, after: { count: items.length }, ip: req.ip });
    return loadMyShop(req);
  });

  // ───── pre-order rounds (UC-13b) ─────

  async function myRound(req: FastifyRequest) {
    const shop = await myShop(req);
    const { id } = req.params as { id: string };
    const round = await db.round.findFirst({ where: { id, shopId: shop.id }, include: roundInclude });
    if (!round) throw notFound('ไม่พบรอบส่งนี้');
    return { shop, round };
  }

  app.post('/my/shop/rounds', async (req, reply) => {
    const shop = await myShop(req);
    if (shop.mode !== 'round') throw badRequest('wrong_mode', 'เปลี่ยนเป็นร้านรอบส่งก่อนตั้งรอบ');
    const body = roundBody.parse(req.body);
    if (body.cutAt <= new Date()) throw badRequest('cut_in_past', 'เวลาปิดรับต้องอยู่ในอนาคต');
    if (body.deliverAt < body.cutAt) throw badRequest('deliver_before_cut', 'เวลาส่งต้องหลังเวลาปิดรับ');
    const valid = await db.menuItem.count({ where: { shopId: shop.id, archivedAt: null, id: { in: body.items.map((i) => i.itemId) } } });
    if (valid !== body.items.length) throw badRequest('bad_items', 'มีเมนูที่ไม่ใช่ของร้านนี้');
    const round = await db.round.create({
      data: {
        shopId: shop.id,
        name: body.name,
        cutAt: body.cutAt,
        deliverAt: body.deliverAt,
        zones: body.zones,
        status: 'open',
        items: { create: body.items.map((i) => ({ itemId: i.itemId, limit: i.limit })) },
      },
      include: roundInclude,
    });
    await audit(db, { condoId: shop.condoId, actorId: req.user!.id, action: 'round.create', targetType: 'round', targetId: round.id, after: { name: round.name, cutAt: round.cutAt.toISOString() }, ip: req.ip });
    reply.status(201);
    return toRoundDto(round, new Map());
  });

  /** "ปิดรับตอนนี้เลย" */
  app.post('/my/shop/rounds/:id/close', async (req) => {
    const { round } = await myRound(req);
    if (round.status !== 'open') throw badRequest('not_open', 'รอบนี้ปิดรับไปแล้ว');
    const r = await db.round.update({ where: { id: round.id }, data: { status: 'closed', cutAt: new Date() }, include: roundInclude });
    return toRoundDto(r, await roundOrderedCounts(db, r.id));
  });

  /** Kitchen sheet: totals per menu + option, and orders grouped by zone. */
  app.get('/my/shop/rounds/:id/summary', async (req) => {
    const { round } = await myRound(req);
    const orders = await db.order.findMany({
      where: { roundId: round.id, status: { notIn: ['cancelled', 'rejected'] } },
      include: { items: true, buyer: { select: { nickname: true } }, payment: true, deliveryPhoto: true },
      orderBy: { number: 'asc' },
    });
    const totals = new Map<string, number>();
    for (const o of orders)
      for (const i of o.items) {
        const opts = (i.options as { name: string }[]).map((x) => x.name).join(', ');
        const key = opts ? `${i.name} (${opts})` : i.name;
        totals.set(key, (totals.get(key) ?? 0) + i.qty);
      }
    const byZone: Record<string, unknown[]> = {};
    for (const o of orders) {
      (byZone[o.zone] ??= []).push({
        orderId: o.id,
        number: o.number,
        buyer: o.buyer.nickname,
        status: o.status,
        slot: o.slot,
        hasPhoto: !!o.deliveryPhoto,
        payRequested: !!o.payRequestedAt,
        paymentStatus: o.payment?.status ?? null,
        totalSatang: o.totalSatang,
        items: o.items.map((i) => ({ name: i.name, qty: i.qty, options: (i.options as { name: string }[]).map((x) => x.name), note: i.note })),
      });
    }
    return {
      round: toRoundDto(round, await roundOrderedCounts(db, round.id)),
      totals: [...totals].map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty),
      byZone,
      counts: {
        orders: orders.length,
        dropped: orders.filter((o) => o.droppedAt).length,
        payRequested: orders.filter((o) => o.payRequestedAt).length,
        paid: orders.filter((o) => o.payment?.status === 'confirmed').length,
      },
    };
  });

  /** "แจ้ง N คนที่วางแล้วให้จ่ายเงิน" — one tap notifies everyone already dropped. */
  app.post('/my/shop/rounds/:id/notify-pay', async (req) => {
    const { shop, round } = await myRound(req);
    const waiting = await db.order.findMany({ where: { roundId: round.id, status: 'dropped', payRequestedAt: null }, select: { id: true, buyerId: true } });
    const res = await db.order.updateMany({
      where: { roundId: round.id, status: 'dropped', payRequestedAt: null },
      data: { payRequestedAt: new Date() },
    });
    if (round.status === 'open' || round.status === 'closed' || round.status === 'delivering')
      await db.round.update({ where: { id: round.id }, data: { status: 'collecting' } });
    await Promise.all(waiting.map((o) => notify(db, { userId: o.buyerId, kind: 'order_pay_requested', title: 'จ่ายเงินได้เลย', body: `${shop.name} แจ้งให้จ่ายเงินรอบ ${round.name}`, href: '/order/' + o.id })));
    await audit(db, { condoId: shop.condoId, actorId: req.user!.id, action: 'round.notify_pay', targetType: 'round', targetId: round.id, after: { notified: res.count }, ip: req.ip });
    return { notified: res.count };
  });

  /** "จบรอบ" — only when nothing is still in progress. */
  app.post('/my/shop/rounds/:id/finish', async (req) => {
    const { shop, round } = await myRound(req);
    const open = await db.order.count({ where: { roundId: round.id, status: { notIn: [...FINAL] } } });
    if (open) throw conflict('round_has_orders', `ยังมี ${open} ออเดอร์ที่ยังไม่จบ`);
    await db.round.update({ where: { id: round.id }, data: { status: 'done' } });
    await audit(db, { condoId: shop.condoId, actorId: req.user!.id, action: 'round.finish', targetType: 'round', targetId: round.id, ip: req.ip });
    return { ok: true };
  });
};

