import { randomUUID } from 'node:crypto';
import { REPORT_REASONS, checkoutBody, promptPayPayload, type OrderDto } from '@sunnymart/shared';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Prisma } from '../db.js';
import { audit } from '../lib/audit.js';
import { notify, sendPush } from '../lib/notifications.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { requirePhoneVerified } from '../lib/verified.js';
import { orderInclude, sellerIdOf, toOrderDto, viewerRole, type OrderFull } from '../lib/order-dto.js';
import {
  CHAT_TTL_MS,
  STRIKES_TO_SUSPEND,
  UNPAID_CANCEL_AFTER_MS,
  endOrder,
  ensurePayment,
  freePayment,
  maybeComplete,
} from '../lib/order-flow.js';
import { effectiveSoldOut, isNowOrderable, menuInclude, roundOrderedCounts } from '../lib/shop.js';
import { MIME_BY_EXT } from '../lib/storage.js';
import { readImageUpload } from '../lib/upload.js';

const sellerTabs = {
  new: { status: { in: ['pending'] } },
  cooking: { status: { in: ['accepted'] } },
  awaiting_pay: { status: { in: ['dropped'] } },
  done: { status: { in: ['completed', 'cancelled', 'rejected'] } },
} satisfies Record<string, Prisma.OrderWhereInput>;

/** What the buyer calls the other side: a food shop, or a neighbour selling an item. */
const sellerWord = (o: { listingId: string | null }) => (o.listingId ? 'ผู้ขาย' : 'ร้าน');

/** "ข้าวผัด ×2, ชาเย็น" — tells the seller which order a notification is about. */
const itemsSummary = (items: { name: string; qty: number }[]) => {
  const text = items.map((i) => (i.qty > 1 ? `${i.name} ×${i.qty}` : i.name)).join(', ');
  return text.length > 60 ? `${text.slice(0, 58)}…` : text;
};

/** Where an order chat photo is served (checked against the order, see the route below). */
const chatPhotoUrl = (orderId: string, key: string) => `/orders/${orderId}/messages/photos/${key.split('/').pop()}`;

export const orderRoutes: FastifyPluginAsync = async (app) => {
  const { db, storage, cipher } = app.deps;
  app.addHook('preHandler', app.authenticate);

  async function loadOrder(req: FastifyRequest, id: string) {
    const o = await db.order.findUnique({ where: { id }, include: orderInclude });
    if (!o) throw notFound('ไม่พบออเดอร์นี้');
    const role = viewerRole(o, req.user!);
    if (!role) throw notFound('ไม่พบออเดอร์นี้');
    return { o, role };
  }
  const asSeller = async (req: FastifyRequest) => {
    const { id } = req.params as { id: string };
    const { o, role } = await loadOrder(req, id);
    if (role !== 'seller') throw forbidden('not_seller', 'เฉพาะร้านของออเดอร์นี้');
    return o;
  };
  const asBuyer = async (req: FastifyRequest) => {
    const { id } = req.params as { id: string };
    const { o, role } = await loadOrder(req, id);
    if (role !== 'buyer') throw forbidden('not_buyer', 'เฉพาะผู้สั่งออเดอร์นี้');
    return o;
  };
  const dto = async (req: FastifyRequest, id: string) => {
    const { o, role } = await loadOrder(req, id);
    return toOrderDto(o, role, new Date(), (value) => cipher.decrypt(value));
  };
  const paymentInfoOf = async (o: OrderFull) => {
    if (o.shopId) {
      const shop = await db.shop.findUniqueOrThrow({ where: { id: o.shopId }, select: { paymentMethod: true, promptpayId: true, promptpayName: true, bankName: true, bankAccountName: true, bankAccountNo: true } });
      if (shop.paymentMethod === 'external') throw badRequest('invalid_shop_payment', 'ร้านอาหารต้องตั้งค่า PromptPay หรือบัญชีธนาคาร');
      return { ...shop, method: shop.paymentMethod };
    }
    const seller = await db.user.findUniqueOrThrow({ where: { id: sellerIdOf(o) } });
    if (!seller.promptpayId) throw badRequest('no_promptpay', 'ผู้ขายยังไม่ได้ตั้ง PromptPay');
    return { method: 'promptpay' as const, promptpayId: seller.promptpayId, promptpayName: seller.nickname, bankName: null, bankAccountName: null, bankAccountNo: null };
  };
  const logStatus = (req: FastifyRequest, o: OrderFull, action: string, after?: Prisma.InputJsonValue) =>
    audit(db, { condoId: o.condoId, actorId: req.user!.id, action, targetType: 'order', targetId: o.id, before: { status: o.status }, after, ip: req.ip });

  // ───── checkout: a multi-shop cart becomes one order per shop ─────

  app.post('/checkout', async (req, reply) => {
    requirePhoneVerified(app.deps.env, req.user!);
    const body = checkoutBody.parse(req.body);
    const buyer = req.user!;
    const checkoutId = randomUUID();
    const now = new Date();

    const pushes: Awaited<ReturnType<typeof notify>>[] = [];
    const created = await db.$transaction(async (tx) => {
      const ids: string[] = [];
      for (const group of body.shops) {
        const shop = await tx.shop.findFirst({ where: { id: group.shopId, condoId: buyer.condoId }, include: { owner: true } });
        if (!shop || shop.owner.status !== 'active' || shop.suspendedAt) throw badRequest('shop_unavailable', 'ร้านนี้ปิดให้บริการแล้ว');
        if (shop.ownerId === buyer.id) throw badRequest('own_shop', 'สั่งจากร้านของตัวเองไม่ได้');

        let round: { id: string; zones: string[] } | null = null;
        let counts = new Map<string, number>();
        let limits = new Map<string, number | null>();
        if (group.roundId) {
          // Lock the round row so two buyers can't both take the last portion.
          await tx.$queryRaw`SELECT id FROM rounds WHERE id = ${group.roundId}::uuid FOR UPDATE`;
          const r = await tx.round.findFirst({ where: { id: group.roundId, shopId: shop.id }, include: { items: true } });
          if (!r || r.status !== 'open' || r.cutAt <= now) throw badRequest('round_closed', `${shop.name} ปิดรับรอบนี้แล้ว`);
          round = r;
          counts = await roundOrderedCounts(tx, r.id);
          limits = new Map(r.items.map((i) => [i.itemId, i.limit]));
        } else if (shop.mode !== 'now' || !isNowOrderable(shop, now)) {
          throw badRequest('shop_closed', `${shop.name} ยังไม่เปิดรับออเดอร์ตอนนี้`);
        }
        const zones = round ? round.zones : shop.zones;
        if (!zones.includes(body.zone)) throw badRequest('zone_unavailable', `${shop.name} ไม่ส่งที่จุดนี้`);

        const items = await tx.menuItem.findMany({
          where: { shopId: shop.id, archivedAt: null, id: { in: group.lines.map((l) => l.itemId) } },
          include: menuInclude,
        });
        const byId = new Map(items.map((i) => [i.id, i]));
        let subtotal = 0;
        const wanted = new Map<string, number>();
        const lines = group.lines.map((line) => {
          const item = byId.get(line.itemId);
          if (!item) throw badRequest('item_unavailable', 'มีเมนูที่ร้านเอาออกไปแล้ว');
          if (effectiveSoldOut(item, now) !== 'no') throw badRequest('sold_out', `${item.name} หมดแล้ว`);
          if (round && !limits.has(item.id)) throw badRequest('not_in_round', `${item.name} ไม่อยู่ในรอบนี้`);
          wanted.set(item.id, (wanted.get(item.id) ?? 0) + line.qty);

          const chosen: { group: string; name: string; extraSatang: number }[] = [];
          for (const g of item.optionGroups) {
            const picks = g.options.filter((o) => line.optionIds.includes(o.id));
            if (g.required && picks.length === 0) throw badRequest('option_required', `${item.name}: กรุณาเลือก${g.name}`);
            if (!g.multi && picks.length > 1) throw badRequest('option_single', `${item.name}: ${g.name} เลือกได้ 1 อย่าง`);
            for (const p of picks) chosen.push({ group: g.name, name: p.name, extraSatang: p.extraPriceSatang });
          }
          const known = new Set(item.optionGroups.flatMap((g) => g.options.map((o) => o.id)));
          if (line.optionIds.some((id) => !known.has(id))) throw badRequest('bad_option', 'ตัวเลือกไม่ถูกต้อง');

          const unit = item.priceSatang + chosen.reduce((s, c) => s + c.extraSatang, 0);
          subtotal += unit * line.qty;
          return { itemId: item.id, name: item.name, qty: line.qty, unitPriceSatang: unit, options: chosen, note: line.note ?? null };
        });

        for (const [itemId, qty] of wanted) {
          const limit = limits.get(itemId);
          if (limit != null && (counts.get(itemId) ?? 0) + qty > limit) {
            const left = Math.max(0, limit - (counts.get(itemId) ?? 0));
            throw conflict('round_limit', `${byId.get(itemId)!.name} เหลือ ${left} ที่`);
          }
        }

        const gpSatang = Math.round((subtotal * shop.gpBps) / 10_000);
        const payNow = !!round && shop.payFirst && subtotal > 0; // nothing to pay for a free order
        if (payNow && shop.paymentMethod === 'external') throw badRequest('invalid_shop_payment', 'ร้านอาหารต้องตั้งค่า PromptPay หรือบัญชีธนาคาร');
        const order = await tx.order.create({
          data: {
            condoId: buyer.condoId,
            buyerId: buyer.id,
            checkoutId,
            shopId: shop.id,
            roundId: round?.id ?? null,
            // Pre-order rounds need no accept tap: the system reserves the portion.
            status: round ? 'accepted' : 'pending',
            acceptedAt: round ? now : null,
            zone: body.zone,
            note: group.note ?? null,
            subtotalSatang: subtotal,
            gpBps: shop.gpBps,
            gpSatang,
            totalSatang: subtotal,
            payRequestedAt: payNow ? now : null,
            items: { create: lines },
          },
        });
        if (payNow) await ensurePayment(tx, order, { method: shop.paymentMethod === 'bank' ? 'bank' : 'promptpay', promptpayId: shop.promptpayId, promptpayName: shop.promptpayName, bankName: shop.bankName, bankAccountName: shop.bankAccountName, bankAccountNo: shop.bankAccountNo });
        await audit(tx, {
          condoId: buyer.condoId,
          actorId: buyer.id,
          action: 'order.create',
          targetType: 'order',
          targetId: order.id,
          after: { shopId: shop.id, roundId: round?.id ?? null, totalSatang: subtotal, lines: lines.length },
          ip: req.ip,
        });
        pushes.push(await notify(tx, { userId: shop.ownerId, kind: 'order_new', title: `ออเดอร์ใหม่ #${order.number} · ห้อง ${buyer.room}`, body: itemsSummary(lines), href: `/order/${order.id}` }));
        ids.push(order.id);
      }
      return ids;
    });
    // Committed: now ring the shops.
    pushes.forEach((row) => sendPush(row));

    const orders = await db.order.findMany({ where: { id: { in: created } }, include: orderInclude, orderBy: { number: 'asc' } });
    reply.status(201);
    return { checkoutId, orders: orders.map((o) => toOrderDto(o, 'buyer', new Date(), (value) => cipher.decrypt(value))) };
  });

  // ───── lists ─────

  app.get('/orders', async (req) => {
    const q = z
      .object({
        scope: z.enum(['buyer', 'seller']).default('buyer'),
        tab: z.enum(['active', 'past', 'new', 'cooking', 'awaiting_pay', 'done']).optional(),
        roundId: z.uuid().optional(),
        /** food = shop orders, market = listing orders */
        kind: z.enum(['food', 'market']).optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(30),
      })
      .parse(req.query);
    const me = req.user!.id;
    let where: Prisma.OrderWhereInput;
    if (q.scope === 'buyer') {
      where = { buyerId: me };
      if (q.tab === 'active') where.status = { in: ['pending', 'accepted', 'dropped'] };
      if (q.tab === 'past') where.status = { in: ['completed', 'cancelled', 'rejected'] };
    } else {
      where = { OR: [{ shop: { ownerId: me } }, { listing: { sellerId: me } }] };
      if (q.tab && q.tab in sellerTabs) Object.assign(where, sellerTabs[q.tab as keyof typeof sellerTabs]);
      if (q.roundId) where.roundId = q.roundId;
      if (q.tab === 'active') where.status = { in: ['pending', 'accepted', 'dropped'] };
      if (q.tab === 'past') where.status = { in: ['completed', 'cancelled', 'rejected'] };
    }
    if (q.kind) where = { AND: [where, q.kind === 'food' ? { shopId: { not: null } } : { listingId: { not: null } }] };
    const [rows, total] = await Promise.all([
      db.order.findMany({
        where,
        include: orderInclude,
        orderBy: { placedAt: q.tab === 'new' || q.tab === 'cooking' ? 'asc' : 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      db.order.count({ where }),
    ]);
    return { items: rows.map((o) => toOrderDto(o, q.scope, new Date(), (value) => cipher.decrypt(value))), page: q.page, pageSize: q.pageSize, total };
  });

  /** All food order conversations visible to this buyer or shop owner. */
  app.get('/orders/chats', async (req) => {
    const me = req.user!.id;
    const now = new Date();
    const chatLive = { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
    const rows = await db.order.findMany({
      where: {
        shopId: { not: null },
        OR: [{ buyerId: me }, { shop: { ownerId: me } }],
        chatMessages: { some: chatLive },
      },
      include: {
        ...orderInclude,
        chatMessages: { where: chatLive, orderBy: { sentAt: 'desc' }, take: 1 },
      },
      orderBy: { placedAt: 'desc' },
      take: 100,
    });
    const unread = await db.chatMessage.groupBy({
      by: ['orderId'],
      where: { orderId: { in: rows.map((o) => o.id) }, senderId: { not: me }, readAt: null, ...chatLive },
      _count: { _all: true },
    });
    const unreadOf = new Map(unread.map((u) => [u.orderId, u._count._all]));
    return rows
      .map((o) => {
        const role = viewerRole(o, req.user!);
        const message = o.chatMessages[0];
        if (!role || !o.shop || !message) return null;
        return {
          id: o.id,
          number: o.number,
          shopName: o.shop.name,
          otherName: role === 'buyer' ? o.shop.owner.nickname : o.buyer.nickname,
          viewerRole: role,
          status: o.status,
          itemSummary: o.items.map((item) => `${item.name} × ${item.qty}`).join(', '),
          lastMessage: {
            text: message.text,
            photo: !!message.photoKey,
            sentAt: message.sentAt.toISOString(),
            mine: message.senderId === me,
          },
          unread: unreadOf.get(o.id) ?? 0,
        };
      })
      .filter((chat): chat is NonNullable<typeof chat> => chat !== null)
      .sort((a, b) => new Date(b.lastMessage.sentAt).getTime() - new Date(a.lastMessage.sentAt).getTime());
  });

  /** Badge counts for the seller home tabs. */
  app.get('/orders/seller-counts', async (req) => {
    const me = req.user!.id;
    const { kind } = z.object({ kind: z.enum(['food', 'market']).optional() }).parse(req.query);
    const base: Prisma.OrderWhereInput = {
      OR: kind === 'food' ? [{ shop: { ownerId: me } }] : kind === 'market' ? [{ listing: { sellerId: me } }] : [{ shop: { ownerId: me } }, { listing: { sellerId: me } }],
    };
    const [n, c, p] = await Promise.all([
      db.order.count({ where: { ...base, ...sellerTabs.new } }),
      db.order.count({ where: { ...base, ...sellerTabs.cooking } }),
      db.order.count({ where: { ...base, ...sellerTabs.awaiting_pay } }),
    ]);
    return { new: n, cooking: c, awaiting_pay: p };
  });

  app.get('/orders/:id', async (req): Promise<OrderDto> => dto(req, (req.params as { id: string }).id));

  // ───── seller actions ─────

  /** UC-06: accept in one tap. A prep time is optional (older clients still send one). */
  app.post('/orders/:id/accept', async (req) => {
    const o = await asSeller(req);
    const { prepMinutes } = z.object({ prepMinutes: z.number().int().min(5).max(120).nullish() }).parse(req.body ?? {});
    if (o.status !== 'pending') throw conflict('bad_state', 'ออเดอร์นี้ไม่ได้รอรับแล้ว');
    await db.$transaction(async (tx) => {
      const accepted = await tx.order.updateMany({ where: { id: o.id, status: 'pending' }, data: { status: 'accepted', acceptedAt: new Date(), prepMinutes: prepMinutes ?? null } });
      if (!accepted.count) throw conflict('bad_state', 'ออเดอร์นี้ไม่ได้รอรับแล้ว');
      if (o.listingId) {
        const qty = o.items.reduce((s, i) => s + i.qty, 0);
        const res = await tx.listing.updateMany({ where: { id: o.listingId, qty: { gte: qty } }, data: { qty: { decrement: qty } } });
        if (!res.count) throw conflict('out_of_stock', 'ของเหลือไม่พอ');
        await tx.listing.updateMany({ where: { id: o.listingId, qty: 0 }, data: { status: 'sold' } });
      }
    });
    await logStatus(req, o, 'order.accept', { status: 'accepted', prepMinutes });
    if (o.listingId) await closeOrdersThatNoLongerFit(req, o.listingId);
    await notify(db, {
      userId: o.buyerId,
      kind: 'order_accepted',
      title: `${sellerWord(o)}รับออเดอร์แล้ว`,
      body: o.listingId ? 'ผู้ขายกำลังเตรียมส่งมอบของให้คุณ' : 'ร้านเริ่มเตรียมของให้คุณแล้ว',
      href: '/order/' + o.id,
    });
    return dto(req, o.id);
  });

  /**
   * Once a listing's stock is taken, pending orders asking for more than is left can never be
   * accepted: close them now so those buyers are not left waiting.
   */
  async function closeOrdersThatNoLongerFit(req: FastifyRequest, listingId: string) {
    const listing = await db.listing.findUnique({ where: { id: listingId } });
    if (!listing) return;
    const waiting = await db.order.findMany({ where: { listingId, status: 'pending' }, include: orderInclude });
    for (const w of waiting) {
      const qty = w.items.reduce((sum, i) => sum + i.qty, 0);
      if (qty <= listing.qty) continue;
      const reason = listing.qty === 0 ? 'ของหมดแล้ว มีคนซื้อไปก่อน' : `ของเหลือไม่พอ (เหลือ ${listing.qty} ชิ้น)`;
      const ended = await endOrder(db, w.id, { status: 'rejected', cancelReason: reason, cancelledAt: new Date() }, 'pending');
      if (!ended) continue;
      await audit(db, { condoId: w.condoId, actorId: req.user!.id, action: 'order.auto_reject', targetType: 'order', targetId: w.id, before: { status: 'pending' }, after: { status: 'rejected', reason } });
      await notify(db, { userId: w.buyerId, kind: 'order_rejected', title: `${listing.title}: ${reason}`, body: 'ออเดอร์นี้ถูกยกเลิกให้อัตโนมัติ ยังไม่มีการเก็บเงิน', href: '/order/' + w.id });
    }
  }

  app.post('/orders/:id/reject', async (req) => {
    const o = await asSeller(req);
    const { reason } = z.object({ reason: z.string().trim().min(1, 'กรุณาบอกเหตุผล').max(120) }).parse(req.body);
    if (o.status !== 'pending' && o.status !== 'accepted') throw conflict('bad_state', 'ยกเลิกออเดอร์นี้ไม่ได้แล้ว');
    await db.$transaction(async (tx) => {
      const ended = await endOrder(tx, o.id, { status: 'rejected', cancelReason: reason, cancelledAt: new Date() }, o.status);
      if (!ended) throw conflict('bad_state', 'สถานะออเดอร์เปลี่ยนแล้ว กรุณาตรวจสอบอีกครั้ง');
      // An accepted market order had taken the stock: put it back on sale.
      if (o.status === 'accepted' && o.listingId) {
        const qty = o.items.reduce((sum, i) => sum + i.qty, 0);
        await tx.listing.update({ where: { id: o.listingId }, data: { qty: { increment: qty } } });
        await tx.listing.updateMany({ where: { id: o.listingId, status: 'sold' }, data: { status: 'active' } });
      }
    });
    await logStatus(req, o, 'order.reject', { status: 'rejected', reason });
    await notify(db, { userId: o.buyerId, kind: 'order_rejected', title: `${sellerWord(o)}ปฏิเสธออเดอร์`, body: reason, href: '/order/' + o.id });
    return dto(req, o.id);
  });

  /** UC-07: drop at building A/B (or door) with one bag photo + slot number per order. */
  app.post('/orders/:id/drop', async (req) => {
    const o = await asSeller(req);
    if (o.status !== 'accepted') throw conflict('bad_state', 'ต้องรับออเดอร์ก่อนวางของ');
    const { file, fields } = await readImageUpload(req, { required: false });
    // Market items can be handed over in person: a place and time instead of a slot and bag photo.
    const meet = o.listingId && fields.handover === 'meet'
      ? z.object({
          meetPlace: z.string().trim().min(1, 'กรุณาบอกจุดนัด').max(60),
          meetAt: z.string().trim().max(40).optional(),
        }).parse(fields)
      : null;
    if (!meet && !file) throw badRequest('photo_required', 'กรุณาถ่ายรูปของที่วาง');
    const slot = meet ? null : z.string().trim().min(1, 'กรุณาใส่เลขช่อง').max(20).parse(fields.slot ?? '');
    const marketPay = o.listingId && o.totalSatang > 0 ? z.object({
      method: z.enum(['promptpay', 'bank_transfer', 'external']).optional(),
      promptpayId: z.string().trim().max(40).optional(),
      bankName: z.string().trim().max(80).optional(),
      bankAccountName: z.string().trim().max(100).optional(),
      bankAccountNumber: z.string().trim().max(40).optional(),
      instructions: z.string().trim().max(300).optional(),
    }).parse(Object.fromEntries(Object.entries(fields).filter(([key]) => !['slot', 'handover', 'meetPlace', 'meetAt'].includes(key)))) : null;
    const now = new Date();
    const free = o.totalSatang <= 0;
    const requestPay = !o.roundId && !free; // rounds notify everyone in one tap later; free orders never ask
    const paymentInfo = o.listingId || free ? null : await paymentInfoOf(o);
    // Stored only once every check above passed; removed again if the transaction below is refused.
    const key = file ? await storage.put('private', file.ext, file.data) : null;
    await db.$transaction(async (tx) => {
      // Only from 'accepted': a double tap, or a buyer cancelling a round order meanwhile, must not be overwritten.
      const dropped = await tx.order.updateMany({
        where: { id: o.id, status: 'accepted' },
        data: {
          status: 'dropped',
          slot,
          droppedAt: now,
          ...(meet ? { handover: 'meet', meetPlace: meet.meetPlace, meetAt: meet.meetAt || null } : {}),
          ...(requestPay && !o.payRequestedAt ? { payRequestedAt: now } : {}),
        },
      });
      if (!dropped.count) throw conflict('bad_state', 'สถานะออเดอร์เปลี่ยนแล้ว กรุณาตรวจสอบอีกครั้ง');
      if (key) await tx.deliveryPhoto.create({ data: { orderId: o.id, photoUrl: key, slot: slot ?? '' } });
      if (o.listingId && marketPay) {
        const sellerId = sellerIdOf(o);
        const saved = await tx.user.findUniqueOrThrow({ where: { id: sellerId } });
        const method = marketPay.method ?? (saved.promptpayId ? 'promptpay' : saved.bankAccountEnc ? 'bank_transfer' : 'external');
        const dbMethod = method === 'bank_transfer' ? 'bank' : method;
        let qrPayload: string | null = null;
        let instructions = marketPay.instructions ?? null;
        if (method === 'promptpay') {
          const id = marketPay.promptpayId || saved.promptpayId;
          if (!id) throw badRequest('payment_details_required', 'กรุณากรอกพร้อมเพย์รับเงิน');
          if (marketPay.promptpayId) await tx.user.update({ where: { id: sellerId }, data: { promptpayId: marketPay.promptpayId } });
          qrPayload = promptPayPayload(id, o.totalSatang);
          instructions = `PromptPay: ${id}`;
        } else if (method === 'bank_transfer') {
          const bankName = marketPay.bankName || saved.bankName;
          const accountName = marketPay.bankAccountName || saved.bankAccountName;
          const accountNumber = marketPay.bankAccountNumber || (saved.bankAccountEnc ? cipher.decrypt(saved.bankAccountEnc) : '');
          if (!bankName || !accountName || !accountNumber) throw badRequest('payment_details_required', 'กรุณากรอกข้อมูลบัญชีธนาคารให้ครบ');
          if (marketPay.bankName || marketPay.bankAccountName || marketPay.bankAccountNumber) await tx.user.update({ where: { id: sellerId }, data: { bankName, bankAccountName: accountName, bankAccountEnc: cipher.encrypt(accountNumber) } });
          instructions = `โอนเข้าธนาคาร ${bankName}\nชื่อบัญชี ${accountName}\nเลขที่บัญชี ${accountNumber}`;
        } else {
          instructions = instructions || 'ผู้ซื้อและผู้ขายนัดหมายวิธีโอนเงินกันเอง';
        }
        const encryptedInstructions = instructions ? cipher.encrypt(instructions) : null;
        const promptpay = method === 'promptpay' ? { promptpayId: marketPay.promptpayId || saved.promptpayId, promptpayName: saved.nickname } : { promptpayId: null, promptpayName: null };
        await tx.payment.upsert({ where: { orderId: o.id }, create: { orderId: o.id, amountSatang: o.totalSatang, qrPayload, method: dbMethod, instructions: encryptedInstructions, ...promptpay }, update: { amountSatang: o.totalSatang, qrPayload, method: dbMethod, instructions: encryptedInstructions, ...promptpay } });
      } else if (free) await freePayment(tx, o.id);
      else if (paymentInfo) await ensurePayment(tx, o, paymentInfo);
      await maybeComplete(tx, o.id);
    }).catch(async (err) => {
      if (key) await storage.remove(key).catch((e) => req.log.warn({ err: e }, 'could not remove unused drop photo'));
      throw err;
    });
    await logStatus(req, o, 'order.drop', { status: 'dropped', slot, ...(meet ? { handover: 'meet' } : {}) });
    // Rounds tell everyone to pay in one tap later (see notify-pay); a normal order asks right away.
    await notify(db, {
      userId: o.buyerId,
      kind: requestPay ? 'order_pay_requested' : 'order_dropped',
      title: meet ? 'ผู้ขายนัดส่งของแล้ว' : requestPay ? 'ของมาถึงแล้ว จ่ายเงินได้เลย' : 'ของมาถึงแล้ว',
      body: (meet
        ? `นัดรับที่ ${meet.meetPlace}${meet.meetAt ? ` · ${meet.meetAt}` : ''}`
        : `${sellerWord(o)}วางของไว้ที่ ${o.zone === 'door' ? 'ล็อบบี้' : `ตึก ${o.zone} ช่อง ${slot}`}`) + (free ? ' · ไม่มีค่าใช้จ่าย' : ''),
      href: '/order/' + o.id,
    });
    return dto(req, o.id);
  });

  /** UC-09: seller checked the bank app and confirms the money arrived. */
  app.post('/orders/:id/confirm-payment', async (req) => {
    const o = await asSeller(req);
    if (!o.payment || !o.payRequestedAt) throw conflict('bad_state', 'ยังไม่ได้แจ้งให้ลูกค้าจ่ายเงิน');
    if (o.payment.status === 'confirmed') return dto(req, o.id);
    if (o.status === 'cancelled' || o.status === 'rejected') throw conflict('bad_state', 'ออเดอร์นี้ถูกยกเลิกแล้ว');
    await db.$transaction(async (tx) => {
      await tx.payment.update({ where: { orderId: o.id }, data: { status: 'confirmed', confirmedAt: new Date() } });
      await maybeComplete(tx, o.id);
    });
    await audit(db, { condoId: o.condoId, actorId: req.user!.id, action: 'payment.confirm', targetType: 'order', targetId: o.id, before: { payment: o.payment.status }, after: { payment: 'confirmed' }, ip: req.ip });
    await notify(db, { userId: o.buyerId, kind: 'payment_confirmed', title: `${sellerWord(o)}ได้รับเงินแล้ว`, body: 'ขอบคุณที่อุดหนุนเพื่อนบ้าน รีวิวให้กันได้เลย', href: '/order/' + o.id });
    return dto(req, o.id);
  });

  /** "ยอดยังไม่เข้า" — the buyer is asked to check and re-send. */
  app.post('/orders/:id/payment-not-received', async (req) => {
    const o = await asSeller(req);
    if (o.payment?.status !== 'slip_uploaded') throw conflict('bad_state', 'ยังไม่มีสลิปให้ตรวจ');
    await db.payment.update({ where: { orderId: o.id }, data: { status: 'not_received' } });
    await audit(db, { condoId: o.condoId, actorId: req.user!.id, action: 'payment.not_received', targetType: 'order', targetId: o.id, ip: req.ip });
    await notify(db, { userId: o.buyerId, kind: 'payment_not_received', title: `${sellerWord(o)}แจ้งว่ายอดยังไม่เข้า`, body: 'ตรวจสอบการโอนแล้วแนบสลิปอีกครั้ง', href: '/order/' + o.id });
    return dto(req, o.id);
  });

  /** After 2h without payment the seller may close the order; the buyer gets a strike (2 = suspended). */
  app.post('/orders/:id/cancel-unpaid', async (req) => {
    const o = await asSeller(req);
    if (o.status !== 'dropped' || !o.payRequestedAt || o.payment?.status === 'confirmed') throw conflict('bad_state', 'ออเดอร์นี้ไม่ได้ค้างจ่าย');
    if (Date.now() - o.payRequestedAt.getTime() < UNPAID_CANCEL_AFTER_MS) throw conflict('too_early', 'รอให้ครบ 2 ชั่วโมงหลังแจ้งจ่ายก่อน');
    await db.$transaction(async (tx) => {
      // Only from 'dropped', and only once: a double tap must not give the buyer two strikes (2 = suspended).
      const ended = await endOrder(tx, o.id, { status: 'cancelled', cancelReason: 'ลูกค้าไม่จ่ายเงิน', cancelledAt: new Date() }, 'dropped');
      if (!ended) throw conflict('bad_state', 'สถานะออเดอร์เปลี่ยนแล้ว กรุณาตรวจสอบอีกครั้ง');
      const paid = await tx.payment.findUnique({ where: { orderId: o.id }, select: { status: true } });
      if (paid?.status === 'confirmed') throw conflict('bad_state', 'ออเดอร์นี้ไม่ได้ค้างจ่าย');
      const buyer = await tx.user.update({ where: { id: o.buyerId }, data: { unpaidStrikes: { increment: 1 } } });
      if (buyer.unpaidStrikes >= STRIKES_TO_SUSPEND && buyer.status === 'active') {
        await tx.user.update({ where: { id: buyer.id }, data: { status: 'suspended' } });
        await audit(tx, { condoId: o.condoId, actorId: null, action: 'user.auto_suspend', targetType: 'user', targetId: buyer.id, reason: `ไม่จ่ายเงิน ${buyer.unpaidStrikes} ครั้ง` });
      }
    });
    await logStatus(req, o, 'order.cancel_unpaid', { status: 'cancelled' });
    return dto(req, o.id);
  });

  // ───── buyer actions ─────

  app.post('/orders/:id/cancel', async (req) => {
    const o = await asBuyer(req);
    const allowed = o.status === 'pending' || (o.roundId && o.status === 'accepted' && o.round && !o.droppedAt);
    if (!allowed) throw conflict('bad_state', 'ร้านรับออเดอร์แล้ว ยกเลิกเองไม่ได้ ทักแชทคุยกับร้านได้เลย');
    if (o.roundId) {
      const r = await db.round.findUniqueOrThrow({ where: { id: o.roundId } });
      if (r.cutAt <= new Date()) throw conflict('bad_state', 'ปิดรับรอบนี้แล้ว ยกเลิกเองไม่ได้');
    }
    const cancelled = await db.$transaction(tx => endOrder(tx, o.id, { status: 'cancelled', cancelReason: 'ลูกค้ายกเลิก', cancelledAt: new Date() }, o.status));
    if (!cancelled) throw conflict('bad_state', 'สถานะออเดอร์เปลี่ยนแล้ว กรุณาตรวจสอบอีกครั้ง');
    await logStatus(req, o, 'order.cancel_by_buyer', { status: 'cancelled' });
    const sellerId = o.shop?.ownerId ?? o.listing?.sellerId;
    if (sellerId) await notify(db, { userId: sellerId, kind: 'order_cancelled', title: `ลูกค้ายกเลิกออเดอร์ #${o.number}`, body: itemsSummary(o.items), href: '/order/' + o.id });
    return dto(req, o.id);
  });

  /** UC-08: upload the transfer slip. Stored encrypted, kept 3 months. */
  app.post('/orders/:id/slip', async (req) => {
    const o = await asBuyer(req);
    if (!o.payRequestedAt || !o.payment) throw conflict('bad_state', 'ร้านยังไม่ได้แจ้งให้จ่ายเงิน');
    if (o.payment.status === 'confirmed') throw conflict('bad_state', 'ร้านยืนยันรับเงินแล้ว');
    if (o.status === 'cancelled' || o.status === 'rejected') throw conflict('bad_state', 'ออเดอร์นี้ถูกยกเลิกแล้ว');
    const { file } = await readImageUpload(req);
    const key = await storage.put('secure', 'enc', cipher.encryptBytes(file!.data));
    const old = o.payment.slipKeyEnc;
    await db.payment.update({
      where: { orderId: o.id },
      data: { slipKeyEnc: cipher.encrypt(`${key}|${file!.ext}`), status: 'slip_uploaded' },
    }).catch(async (err) => {
      await storage.remove(key).catch((e) => req.log.warn({ err: e }, 'could not remove unused slip'));
      throw err;
    });
    await db.order.update({ where: { id: o.id }, data: { slipAt: new Date() } });
    if (old) await storage.remove(cipher.decrypt(old).split('|')[0]!);
    await audit(db, { condoId: o.condoId, actorId: req.user!.id, action: 'payment.slip_upload', targetType: 'order', targetId: o.id, ip: req.ip });
    await notify(db, { userId: sellerIdOf(o), kind: 'payment_slip', title: 'ลูกค้าส่งสลิปแล้ว', body: `ออเดอร์ #${o.number} · เช็กยอดในแอปธนาคารแล้วกดยืนยันรับเงิน`, href: '/order/' + o.id });
    return dto(req, o.id);
  });

  // ───── files: only the two parties (and admins via /admin) ─────

  app.get('/orders/:id/photo', async (req, reply) => {
    const { o, role } = await loadOrder(req, (req.params as { id: string }).id);
    if (role === 'admin') throw forbidden('use_admin', 'แอดมินดูผ่านหน้าแอดมิน');
    if (!o.deliveryPhoto) throw notFound('ยังไม่มีรูป');
    const data = await storage.get(o.deliveryPhoto.photoUrl);
    if (!data) throw notFound('ไม่พบรูป');
    const ext = o.deliveryPhoto.photoUrl.split('.').pop() ?? 'jpg';
    return reply.header('content-type', MIME_BY_EXT[ext] ?? 'image/jpeg').header('cache-control', 'private, max-age=3600').send(data);
  });

  app.get('/orders/:id/slip', async (req, reply) => {
    const { o, role } = await loadOrder(req, (req.params as { id: string }).id);
    if (role === 'admin') throw forbidden('use_admin', 'แอดมินดูสลิปผ่านหน้าแอดมิน (มีบันทึกการเปิดดู)');
    if (!o.payment?.slipKeyEnc) throw notFound('ยังไม่มีสลิป');
    const [key, ext] = cipher.decrypt(o.payment.slipKeyEnc).split('|');
    const raw = await storage.get(key!);
    if (!raw) throw notFound('ไม่พบสลิป');
    return reply.header('content-type', MIME_BY_EXT[ext ?? 'jpg'] ?? 'image/jpeg').header('cache-control', 'private, no-store').send(cipher.decryptBytes(raw));
  });

  // ───── chat (UC-10): hard-deleted 12h after the order ends ─────

  app.get('/orders/:id/messages', async (req) => {
    const { o, role } = await loadOrder(req, (req.params as { id: string }).id);
    if (role === 'admin') throw forbidden('private_chat', 'แชทเป็นเรื่องระหว่างผู้ซื้อกับร้าน');
    const msgs = await db.chatMessage.findMany({ where: { orderId: o.id }, orderBy: { sentAt: 'asc' }, take: 500 });
    await db.chatMessage.updateMany({ where: { orderId: o.id, senderId: { not: req.user!.id }, readAt: null }, data: { readAt: new Date() } });
    return msgs.map((m) => ({ id: m.id, senderId: m.senderId, text: m.text, photoUrl: m.photoKey ? chatPhotoUrl(o.id, m.photoKey) : null, sentAt: m.sentAt.toISOString(), readAt: m.readAt?.toISOString() ?? null, mine: m.senderId === req.user!.id }));
  });

  /** A photo sent in an order chat, only for the buyer and the shop of that order. */
  app.get('/orders/:id/messages/photos/:name', async (req, reply) => {
    const { id, name } = z.object({ id: z.string(), name: z.string().regex(/^[\w-]+\.(jpg|png|webp|heic)$/) }).parse(req.params);
    const { o, role } = await loadOrder(req, id);
    if (role === 'admin') throw forbidden('private_chat', 'แชทเป็นเรื่องระหว่างผู้ซื้อกับร้าน');
    const m = await db.chatMessage.findFirst({ where: { orderId: o.id, photoKey: `private/${name}` } });
    const data = m && (await storage.get(m.photoKey!));
    if (!data) throw notFound('ไม่พบรูป');
    return reply.header('content-type', MIME_BY_EXT[name.split('.').pop()!] ?? 'image/jpeg').header('cache-control', 'private, no-store').send(data);
  });

  app.post('/orders/:id/messages', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { o, role } = await loadOrder(req, (req.params as { id: string }).id);
    if (role === 'admin') throw forbidden('private_chat', 'แชทเป็นเรื่องระหว่างผู้ซื้อกับร้าน');
    const { text } = z.object({ text: z.string().trim().min(1).max(1000) }).parse(req.body);
    if (o.endedAt && o.endedAt.getTime() + CHAT_TTL_MS <= Date.now()) throw conflict('chat_closed', 'แชทของออเดอร์นี้ปิดแล้ว');
    const m = await db.chatMessage.create({
      data: { orderId: o.id, senderId: req.user!.id, text, expiresAt: o.endedAt ? new Date(o.endedAt.getTime() + CHAT_TTL_MS) : null },
    });
    reply.status(201);
    return { id: m.id, senderId: m.senderId, text: m.text, photoUrl: null, sentAt: m.sentAt.toISOString(), readAt: null, mine: true };
  });

  app.post('/orders/:id/messages/photo', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { o, role } = await loadOrder(req, (req.params as { id: string }).id);
    if (role === 'admin') throw forbidden('private_chat', 'แชทเป็นเรื่องระหว่างผู้ซื้อกับร้าน');
    if (o.endedAt && o.endedAt.getTime() + CHAT_TTL_MS <= Date.now()) throw conflict('chat_closed', 'แชทของออเดอร์นี้ปิดแล้ว');
    const { file } = await readImageUpload(req);
    const key = await storage.put('private', file!.ext, file!.data);
    const m = await db.chatMessage.create({ data: { orderId: o.id, senderId: req.user!.id, text: '', photoKey: key, expiresAt: o.endedAt ? new Date(o.endedAt.getTime() + CHAT_TTL_MS) : null } });
    reply.status(201);
    return { id: m.id, senderId: m.senderId, text: '', photoUrl: chatPhotoUrl(o.id, key), sentAt: m.sentAt.toISOString(), readAt: null, mine: true };
  });

  // ───── reviews (UC-17) and reports ─────

  app.post('/orders/:id/review', async (req, reply) => {
    const o = await asBuyer(req);
    const body = z
      .object({ rating: z.number().int().min(1).max(5), tags: z.array(z.string().max(20)).max(5).default([]), text: z.string().trim().max(500).nullish(), photoUrls: z.array(z.string().max(300)).max(4).default([]) })
      .parse(req.body);
    if (o.status !== 'completed') throw conflict('bad_state', 'รีวิวได้หลังออเดอร์สำเร็จ');
    if (o.review) throw conflict('already_reviewed', 'รีวิวออเดอร์นี้แล้ว');
    await db.review.create({ data: { orderId: o.id, reviewerId: req.user!.id, shopId: o.shopId, rating: body.rating, tags: body.tags, text: body.text ?? null, photoUrls: body.photoUrls } });
    reply.status(201);
    return dto(req, o.id);
  });

  app.post('/reviews/:id/reply', async (req) => {
    const { id } = req.params as { id: string };
    const { reply: text } = z.object({ reply: z.string().trim().min(1).max(300) }).parse(req.body);
    const review = await db.review.findUnique({ where: { id }, include: { shop: true, order: { include: { listing: true } } } });
    const ownerId = review?.shop?.ownerId ?? review?.order.listing?.sellerId;
    if (!review || ownerId !== req.user!.id) throw notFound('ไม่พบรีวิว');
    if (review.reply) throw conflict('already_replied', 'ตอบรีวิวนี้ไปแล้ว (ตอบได้ครั้งเดียว)');
    await db.review.update({ where: { id }, data: { reply: text, repliedAt: new Date() } });
    return { ok: true };
  });

  app.get('/my/reviews', async (req) => {
    const rows = await db.review.findMany({
      where: { OR: [{ shop: { ownerId: req.user!.id } }, { order: { listing: { sellerId: req.user!.id } } }] },
      include: { reviewer: { select: { nickname: true } }, order: { select: { number: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => ({ id: r.id, rating: r.rating, tags: r.tags, text: r.text, photoUrls: r.photoUrls, reply: r.reply, reviewer: r.reviewer.nickname, orderNumber: r.order.number, createdAt: r.createdAt.toISOString() }));
  });

  app.post('/reports', async (req, reply) => {
    const body = z
      .object({
        orderId: z.uuid().optional(),
        listingId: z.uuid().optional(),
        postId: z.uuid().optional(),
        bookingId: z.uuid().optional(),
        shopItemId: z.uuid().optional(),
        reason: z.enum(Object.keys(REPORT_REASONS) as [keyof typeof REPORT_REASONS]),
        detail: z.string().trim().max(1000).nullish(),
      })
      .refine((b) => b.orderId || b.listingId || b.postId || b.bookingId || b.shopItemId, 'ต้องระบุรายการที่ต้องการแจ้ง')
      .parse(req.body);
    if (body.orderId) await loadOrder(req, body.orderId);
    if (body.listingId && !(await db.listing.findFirst({ where: { id: body.listingId, condoId: req.user!.condoId } }))) throw notFound();
    if (body.postId && !(await db.post.findFirst({ where: { id: body.postId, deletedAt: null, author: { condoId: req.user!.condoId } } }))) throw notFound();
    if (body.shopItemId && !(await db.menuItem.findFirst({ where: { id: body.shopItemId, shop: { condoId: req.user!.condoId } } }))) throw notFound();
    if (body.bookingId && !(await db.booking.findFirst({ where: { id: body.bookingId, OR: [{ buyerId: req.user!.id }, { provider: { ownerId: req.user!.id } }] } }))) throw notFound();
    const report = await db.report.create({
      data: { reporterId: req.user!.id, orderId: body.orderId ?? null, listingId: body.listingId ?? null, postId: body.postId ?? null, bookingId: body.bookingId ?? null, menuItemId: body.shopItemId ?? null, reason: body.reason, detail: body.detail ?? null },
    });
    const admins = await db.user.findMany({ where: { condoId: req.user!.condoId, role: 'admin', status: 'active' }, select: { id: true } });
    await Promise.all(admins.map(a => notify(db, { userId: a.id, kind: 'report_new', title: 'มีเรื่องร้องเรียนใหม่', body: 'มีลูกบ้านส่งเรื่องให้ตรวจสอบ', href: '/admin' })));
    await audit(db, { condoId: req.user!.condoId, actorId: req.user!.id, action: 'report.create', targetType: 'report', targetId: report.id, after: { reason: body.reason }, ip: req.ip });
    reply.status(201);
    return { id: report.id };
  });
  app.get('/my/reports', async (req) => db.report.findMany({ where: { reporterId: req.user!.id }, orderBy: { createdAt: 'desc' }, take: 50 }));
};
