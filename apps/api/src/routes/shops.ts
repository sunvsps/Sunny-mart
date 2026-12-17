import { verifiedBy } from '../lib/verified.js';
import type { ShopDetailDto } from '@sunnymart/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { notFound } from '../lib/errors.js';
import {
  effectiveStatus,
  isRoundOrderable,
  menuInclude,
  roundOrderedCounts,
  shopCardInclude,
  shopRatings,
  toMenuItemDto,
  toShopCard,
} from '../lib/shop.js';

const shortCodeParams = z.object({ code: z.string().regex(/^[0-9a-f]{8}$/i) });
const listQuery = z.object({ mode: z.enum(['now', 'round']).optional(), q: z.string().trim().max(50).optional() });

/** Public shop browsing uses the configured condo for guests. */
export const shopRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app.deps;
  app.addHook('preHandler', app.browseAuthenticate);

  app.get('/shops', async (req) => {
    const { mode, q } = listQuery.parse(req.query);
    const shops = await db.shop.findMany({
      where: {
        condoId: req.user?.condoId ?? app.deps.env.DEFAULT_CONDO_ID,
        owner: { status: 'active' },
        suspendedAt: null,
        ...(mode ? { mode } : {}),
        ...(q
          ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { menuItems: { some: { name: { contains: q, mode: 'insensitive' }, archivedAt: null } } }] }
          : {}),
      },
      include: shopCardInclude,
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
    const ratings = await shopRatings(db, shops.map((s) => s.id));
    const cards = shops.map((s) => toShopCard(s, ratings.get(s.id) ?? null));
    // Orderable shops first, then by name.
    return cards.sort((a, b) => Number(b.orderable) - Number(a.orderable) || a.name.localeCompare(b.name, 'th'));
  });

  /** Short share link: the first 8 hex characters of a shop's id → the full id. */
  app.get('/shops/by-code/:code', async (req) => {
    const { code } = shortCodeParams.parse(req.params);
    const condoId = req.user?.condoId ?? app.deps.env.DEFAULT_CONDO_ID;
    const rows = await db.$queryRaw<{ id: string }[]>`
      SELECT id::text AS id FROM shops WHERE condo_id = ${condoId}::uuid AND id::text LIKE ${`${code.toLowerCase()}%`} LIMIT 2`;
    // Two shops sharing a prefix is very unlikely, but never send the buyer to the wrong one.
    if (rows.length !== 1) throw notFound('ไม่พบร้านนี้');
    return { id: rows[0]!.id };
  });

  app.get('/shops/:id', async (req): Promise<ShopDetailDto> => {
    const { id } = req.params as { id: string };
    const shop = await db.shop.findFirst({
      where: { id, condoId: req.user?.condoId ?? app.deps.env.DEFAULT_CONDO_ID, owner: { status: 'active' }, suspendedAt: null },
      include: {
        ...shopCardInclude,
        menuItems: { where: { archivedAt: null }, include: menuInclude, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
        reviews: { where: { hiddenAt: null }, orderBy: { createdAt: 'desc' }, take: 20, include: { reviewer: { select: { nickname: true } } } },
      },
    });
    if (!shop) throw notFound('ไม่พบร้านนี้');
    const ratings = await shopRatings(db, [shop.id]);
    const card = toShopCard(shop, ratings.get(shop.id) ?? null);

    let menu = shop.menuItems.map((m) => toMenuItemDto(m));
    const round = shop.mode === 'round' ? shop.rounds[0] : null;
    if (round && isRoundOrderable(round)) {
      const full = await db.round.findUniqueOrThrow({ where: { id: round.id }, include: { items: true } });
      const counts = await roundOrderedCounts(db, round.id);
      const limits = new Map(full.items.map((i) => [i.itemId, i.limit]));
      menu = shop.menuItems
        .filter((m) => limits.has(m.id))
        .map((m) => {
          const limit = limits.get(m.id) ?? null;
          return toMenuItemDto(m, limit === null ? null : Math.max(0, limit - (counts.get(m.id) ?? 0)));
        });
    }

    return {
      ...card,
      status: effectiveStatus(shop),
      hours: (shop.hours as ShopDetailDto['hours']) ?? null,
      busyUntil: shop.busyUntil?.toISOString() ?? null,
      payFirst: shop.payFirst,
      bio: shop.bio,
      ownerVerified: verifiedBy(await db.user.findUniqueOrThrow({ where: { id: shop.ownerId }, select: { phoneHash: true, emailVerifiedAt: true } })),
      menu,
      reviews: shop.reviews.map((r) => ({
        rating: r.rating,
        text: r.text,
        reply: r.reply,
        photoUrls: r.photoUrls,
        createdAt: r.createdAt.toISOString(),
        reviewer: r.reviewer.nickname,
      })),
    };
  });

  app.get('/shops/:id/reviews', async (req) => {
    const { id } = req.params as { id: string };
    const shop = await db.shop.findFirst({
      where: { id, condoId: req.user?.condoId ?? app.deps.env.DEFAULT_CONDO_ID, owner: { status: 'active' }, suspendedAt: null },
      select: { id: true },
    });
    if (!shop) throw notFound('ไม่พบร้านนี้');
    const reviews = await db.review.findMany({
      where: { shopId: shop.id, hiddenAt: null },
      orderBy: { createdAt: 'desc' },
      include: { reviewer: { select: { nickname: true } } },
    });
    return reviews.map((r) => ({
      rating: r.rating,
      text: r.text,
      reply: r.reply,
      photoUrls: r.photoUrls,
      createdAt: r.createdAt.toISOString(),
      reviewer: r.reviewer.nickname,
    }));
  });
};
