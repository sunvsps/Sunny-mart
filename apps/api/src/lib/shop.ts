import { bangkokStartOfDay, withinHours, type MenuItemDto, type RoundDto, type ShopCardDto, type ShopHours, type Zone } from '@sunnymart/shared';
import type { Db, Prisma } from '../db.js';

export const menuInclude = {
  optionGroups: { orderBy: { sortOrder: 'asc' }, include: { options: { orderBy: { sortOrder: 'asc' } } } },
} satisfies Prisma.MenuItemInclude;
export type MenuItemFull = Prisma.MenuItemGetPayload<{ include: typeof menuInclude }>;

/** "Sold out today" switches itself back on after Bangkok midnight. */
export function effectiveSoldOut(item: { soldOut: 'no' | 'today' | 'indefinite'; soldOutAt: Date | null }, now = new Date()) {
  if (item.soldOut === 'today' && item.soldOutAt && item.soldOutAt < bangkokStartOfDay(now)) return 'no' as const;
  return item.soldOut;
}

export function toMenuItemDto(item: MenuItemFull, remaining?: number | null): MenuItemDto {
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    section: item.section,
    priceSatang: item.priceSatang,
    photoUrl: item.photoUrl,
    recommended: item.recommended,
    soldOut: effectiveSoldOut(item),
    optionGroups: item.optionGroups.map((g) => ({
      id: g.id,
      name: g.name,
      required: g.required,
      multi: g.multi,
      options: g.options.map((o) => ({ id: o.id, name: o.name, extraSatang: o.extraPriceSatang })),
    })),
    ...(remaining !== undefined ? { remaining } : {}),
  };
}

type ShopForStatus = { mode: 'now' | 'round'; status: 'open' | 'busy' | 'paused'; busyUntil: Date | null; hours: unknown };

/** Busy ends by itself after its 15 minutes. */
export function effectiveStatus(shop: ShopForStatus, now = new Date()) {
  if (shop.status === 'busy' && shop.busyUntil && shop.busyUntil < now) return 'open' as const;
  return shop.status;
}

export function isNowOrderable(shop: ShopForStatus, now = new Date()) {
  return shop.mode === 'now' && effectiveStatus(shop, now) !== 'paused' && withinHours(shop.hours as ShopHours, now);
}

export function isRoundOrderable(round: { status: string; cutAt: Date } | null | undefined, now = new Date()) {
  return !!round && round.status === 'open' && round.cutAt > now;
}

/** Quantity already ordered per menu item in a round (excluding cancelled/rejected orders). */
export async function roundOrderedCounts(db: Pick<Db, 'orderItem'>, roundId: string) {
  const rows = await db.orderItem.groupBy({
    by: ['itemId'],
    where: { order: { roundId, status: { notIn: ['cancelled', 'rejected'] } } },
    _sum: { qty: true },
  });
  return new Map(rows.map((r) => [r.itemId ?? '', r._sum.qty ?? 0]));
}

export const roundInclude = { items: true } satisfies Prisma.RoundInclude;
export type RoundFull = Prisma.RoundGetPayload<{ include: typeof roundInclude }>;

export function toRoundDto(r: RoundFull, counts: Map<string, number>): RoundDto {
  return {
    id: r.id,
    name: r.name,
    cutAt: r.cutAt.toISOString(),
    deliverAt: r.deliverAt.toISOString(),
    zones: r.zones as Zone[],
    status: r.status,
    items: r.items.map((i) => ({ itemId: i.itemId, limit: i.limit, ordered: counts.get(i.itemId) ?? 0 })),
  };
}

export const shopCardInclude = {
  owner: { select: { room: true, nickname: true } },
  rounds: { where: { status: 'open' }, orderBy: { cutAt: 'asc' }, take: 1 },
  menuItems: { where: { archivedAt: null }, orderBy: [{ recommended: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }], take: 3 },
  _count: { select: { menuItems: { where: { archivedAt: null } } } },
} satisfies Prisma.ShopInclude;
export type ShopCardRow = Prisma.ShopGetPayload<{ include: typeof shopCardInclude }>;

export function toShopCard(shop: ShopCardRow, rating: { avg: number; count: number } | null, now = new Date()): ShopCardDto {
  const open = shop.rounds.find((r) => isRoundOrderable(r, now)) ?? null;
  return {
    id: shop.id,
    name: shop.name,
    category: shop.category,
    photoUrl: shop.photoUrl,
    mode: shop.mode,
    status: effectiveStatus(shop, now),
    orderable: shop.mode === 'now' ? isNowOrderable(shop, now) : !!open,
    zones: shop.zones as Zone[],
    ownerId: shop.ownerId,
    ownerRoom: shop.owner.room,
    ownerNickname: shop.owner.nickname,
    menuCount: shop._count.menuItems,
    topItems: shop.menuItems.slice(0, 3).map((m) => ({ id: m.id, name: m.name, priceSatang: m.priceSatang, photoUrl: m.photoUrl })),
    rating,
    openRound: open ? { id: open.id, name: open.name, cutAt: open.cutAt.toISOString(), deliverAt: open.deliverAt.toISOString() } : null,
  };
}

export async function shopRatings(db: Pick<Db, 'review'>, shopIds: string[]) {
  if (!shopIds.length) return new Map<string, { avg: number; count: number }>();
  const rows = await db.review.groupBy({ by: ['shopId'], where: { shopId: { in: shopIds } }, _avg: { rating: true }, _count: true });
  return new Map(rows.map((r) => [r.shopId ?? '', { avg: Math.round((r._avg.rating ?? 0) * 10) / 10, count: r._count }]));
}
