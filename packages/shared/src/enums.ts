// Keep these string unions in sync with the Prisma enums in apps/api/prisma/schema.prisma.

export const BUILDINGS = ['A', 'B'] as const;
export type Building = (typeof BUILDINGS)[number];

export const USER_ROLES = ['member', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['active', 'suspended', 'deleted'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/** A shop runs one mode at a time: normal (order now) or pre-order rounds. */
export const SHOP_MODES = ['now', 'round'] as const;
export type ShopMode = (typeof SHOP_MODES)[number];

export const SHOP_STATUSES = ['open', 'busy', 'paused'] as const;
export type ShopStatus = (typeof SHOP_STATUSES)[number];

export const ORDER_STATUSES = [
  'pending', // waiting for the shop to accept (auto-cancel after 15 min)
  'accepted', // shop is preparing
  'dropped', // shop dropped it at building A/B with photo + slot; buyer must pay
  'slip_uploaded', // buyer uploaded a slip; seller must confirm
  'completed', // seller confirmed the money arrived
  'rejected',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Items that may never be sold (decision #5). */
export const BANNED_CATEGORIES = ['medicine', 'alcohol', 'pets'] as const;
