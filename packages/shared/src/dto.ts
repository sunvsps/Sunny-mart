import { z } from 'zod';
import type { Building, OrderStatus, ShopAvailabilityMode, ShopMode, ShopStatus } from './enums.js';
import { normalizePromptPayId } from './promptpay.js';

// ───────── inputs (validated on both sides) ─────────

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'เวลาไม่ถูกต้อง');
/** `door` is kept as the stored code; since the ตลาดลูกบ้าน redesign it means "meet at the lobby". */
export const ZONES = ['A', 'B', 'door'] as const;
export type Zone = (typeof ZONES)[number];
export const ZONE_LABELS: Record<Zone, string> = { A: 'ตึก A', B: 'ตึก B', door: 'นัดรับที่ล็อบบี้' };

export const promptpaySchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizePromptPayId(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'PromptPay ต้องเป็นเบอร์มือถือ หรือเลขบัตรประชาชน 13 หลัก' });
      return z.NEVER;
    }
    return n;
  });

/** Food shop kinds; a shop can pick more than one, stored joined with CATEGORY_SEP. */
export const SHOP_CATEGORIES = ['อาหาร', 'ขนม/เบเกอรี่', 'เครื่องดื่ม'] as const;
export const CATEGORY_SEP = ' · ';
export const shopKinds = (category: string) => category.split(CATEGORY_SEP).filter(Boolean);

export const shopUpsertBody = z.object({
  name: z.string().trim().min(1, 'กรุณาตั้งชื่อร้าน').max(40),
  category: z.string().trim().min(1, 'เลือกประเภทร้านอย่างน้อย 1 อย่าง').max(60),
  paymentMethod: z.enum(['promptpay', 'bank']),
  promptpayId: promptpaySchema,
  promptpayName: z.string().trim().max(80).nullish().transform((v) => v || null),
  bankName: z.string().trim().max(40).nullish().transform((v) => v || null),
  bankAccountName: z.string().trim().max(80).nullish().transform((v) => v || null),
  bankAccountNo: z.string().trim().max(30).nullish().transform((v) => v || null),
  photoUrl: z.string().max(300).nullish(),
  bio: z.string().trim().max(300, 'แนะนำร้านได้ไม่เกิน 300 ตัวอักษร').nullish().transform((v) => (v === undefined ? undefined : v || null)),
  zones: z.array(z.enum(ZONES)).min(1, 'เลือกจุดส่งอย่างน้อย 1 จุด'),
  hours: z.object({ open: hhmm, close: hhmm }).nullable(),
  payFirst: z.boolean().default(false),
});
export type ShopUpsertBody = z.input<typeof shopUpsertBody>;

export const optionGroupInput = z.object({
  name: z.string().trim().min(1, 'กรุณาตั้งชื่อกลุ่มตัวเลือก').max(40),
  required: z.boolean(),
  multi: z.boolean(),
  options: z
    .array(z.object({ name: z.string().trim().min(1).max(40), extraSatang: z.number().int().min(0).max(1_000_000) }))
    .min(1, 'กลุ่มตัวเลือกต้องมีอย่างน้อย 1 ตัวเลือก'),
});
export type OptionGroupInput = z.infer<typeof optionGroupInput>;

export const menuItemBody = z.object({
  name: z.string().trim().min(1, 'กรุณาใส่ชื่อเมนู').max(60),
  description: z.string().trim().max(200).nullish(),
  section: z.string().trim().max(30).nullish(),
  priceSatang: z.number().int().min(0).max(10_000_000),
  photoUrl: z.string().min(1, 'กรุณาใส่รูปเมนู').max(300),
  recommended: z.boolean().default(false),
  optionGroups: z.array(optionGroupInput).max(10).default([]),
  /** Set after the seller saw the banned-item warning and confirmed it's fine. */
  confirmNotBanned: z.boolean().optional(),
});
export type MenuItemBody = z.input<typeof menuItemBody>;

export const roundBody = z.object({
  name: z.string().trim().min(1).max(30),
  cutAt: z.coerce.date(),
  deliverAt: z.coerce.date(),
  zones: z.array(z.enum(ZONES)).min(1),
  items: z.array(z.object({ itemId: z.uuid(), limit: z.number().int().positive().nullable() })).min(1, 'เลือกเมนูของรอบอย่างน้อย 1 เมนู'),
});
export type RoundBody = z.input<typeof roundBody>;

export const cartLine = z.object({
  itemId: z.uuid(),
  qty: z.number().int().min(1).max(50),
  optionIds: z.array(z.uuid()).default([]),
  note: z.string().trim().max(120).nullish(),
});
export type CartLine = z.input<typeof cartLine>;

export const checkoutBody = z.object({
  zone: z.enum(ZONES),
  shops: z
    .array(z.object({ shopId: z.uuid(), roundId: z.uuid().nullish(), note: z.string().trim().max(200).nullish(), lines: z.array(cartLine).min(1) }))
    .min(1)
    .max(10),
});
export type CheckoutBody = z.input<typeof checkoutBody>;

export const LISTING_CONDITIONS = ['new', 'like_new', 'good', 'fair'] as const;
export type ListingCondition = (typeof LISTING_CONDITIONS)[number];

/** A listing shows up to this many photos; the first one is its cover. */
export const LISTING_MAX_PHOTOS = 10;

export const listingBody = z.object({
  kind: z.enum(['used', 'preorder']),
  title: z.string().trim().min(1, 'กรุณาใส่ชื่อสินค้า').max(60),
  description: z.string().trim().max(500).nullish(),
  category: z.string().trim().min(1).max(30),
  condition: z.enum(LISTING_CONDITIONS).nullish(),
  priceSatang: z.number().int().min(0).max(100_000_000),
  qty: z.number().int().min(1).max(999),
  photoUrls: z.array(z.string().max(300)).min(1, 'ใส่รูปอย่างน้อย 1 รูป').max(LISTING_MAX_PHOTOS, `ใส่รูปได้ไม่เกิน ${LISTING_MAX_PHOTOS} รูป`),
  pickup: z.array(z.enum(ZONES)).min(1),
  closeAt: z.coerce.date().nullish(),
  deliverAt: z.coerce.date().nullish(),
  confirmNotBanned: z.boolean().optional(),
});
export type ListingBody = z.input<typeof listingBody>;
export const listingBatchBody = z.object({ listings: z.array(listingBody).min(1, 'เพิ่มสินค้าอย่างน้อย 1 รายการ').max(20, 'ลงขายได้สูงสุด 20 รายการต่อครั้ง') });
export type ListingBatchBody = z.input<typeof listingBatchBody>;

export const REPORT_REASONS = {
  banned_item: 'เป็นของห้ามขาย',
  not_received: 'ไม่ได้รับของ',
  not_paid: 'ผู้ซื้อไม่จ่ายเงิน',
  wrong_item: 'ของไม่ตรงปก',
  rude: 'พฤติกรรมไม่เหมาะสม',
  other: 'อื่น ๆ',
} as const;

// ───────── outputs ─────────

export type OptionDto = { id: string; name: string; extraSatang: number };
export type OptionGroupDto = { id: string; name: string; required: boolean; multi: boolean; options: OptionDto[] };
export type MenuItemDto = {
  id: string;
  name: string;
  description: string | null;
  section: string | null;
  priceSatang: number;
  photoUrl: string;
  recommended: boolean;
  soldOut: 'no' | 'indefinite';
  optionGroups: OptionGroupDto[];
  /** Pre-order rounds only: remaining quantity, null = unlimited */
  remaining?: number | null;
};

export type RoundDto = {
  id: string;
  name: string;
  cutAt: string;
  deliverAt: string;
  zones: Zone[];
  status: 'draft' | 'open' | 'closed' | 'delivering' | 'collecting' | 'done';
  items: { itemId: string; limit: number | null; ordered: number }[];
};

export type ShopCardDto = {
  id: string;
  name: string;
  category: string;
  photoUrl: string | null;
  mode: ShopMode;
  status: ShopStatus;
  availabilityMode: ShopAvailabilityMode;
  /** Can a buyer order right now (open, within hours, or a round still taking orders) */
  orderable: boolean;
  zones: Zone[];
  ownerId: string;
  ownerNickname: string;
  menuCount: number;
  /** Up to 3 dishes for the card preview, recommended first */
  topItems: { id: string; name: string; priceSatang: number; photoUrl: string }[];
  rating: { avg: number; count: number } | null;
  openRound: Pick<RoundDto, 'id' | 'name' | 'cutAt' | 'deliverAt'> | null;
};

/** What a "verified" badge may honestly claim about a resident. */
export type Verified = 'phone' | 'email' | null;

export type ShopDetailDto = ShopCardDto & {
  /** The shop's own short intro, null when not written */
  bio: string | null;
  /** How the owner's identity was checked: a phone OTP, an email OTP, or not at all. */
  ownerVerified: Verified;
  hours: { open: string; close: string } | null;
  busyUntil: string | null;
  payFirst: boolean;
  menu: MenuItemDto[];
  reviews: { rating: number; text: string | null; reply: string | null; photoUrls: string[]; createdAt: string; reviewer: string }[];
};

export type MyShopDto = ShopDetailDto & {
  paymentMethod: 'promptpay' | 'bank';
  promptpayId: string | null;
  promptpayName: string | null;
  bankName: string | null;
  bankAccountName: string | null;
  bankAccountNo: string | null;
  gpBps: number;
  /** Set when an admin suspended the shop: it cannot reopen until lifted. */
  suspended?: { at: string; reason: string | null } | null;
  rounds: RoundDto[];
  /** Pending orders in an unfinished round lock the switch back to normal mode */
  modeLock: { locked: boolean; pendingOrders: number };
};

export type OrderLineDto = { name: string; qty: number; unitPriceSatang: number; options: { group: string; name: string; extraSatang: number }[]; note: string | null };

export type OrderDto = {
  id: string;
  number: number;
  status: OrderStatus;
  checkoutId: string;
  zone: Zone;
  slot: string | null;
  note: string | null;
  prepMinutes: number | null;
  subtotalSatang: number;
  gpSatang: number;
  totalSatang: number;
  cancelReason: string | null;
  placedAt: string;
  acceptedAt: string | null;
  droppedAt: string | null;
  payRequestedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  readyBy: string | null;
  shop: { id: string; name: string; mode: ShopMode } | null;
  listing: { id: string; title: string; kind: 'used' | 'preorder'; photoUrl: string | null } | null;
  round: { id: string; name: string; deliverAt: string } | null;
  buyer: { id: string; nickname: string; building: Building; room: string };
  seller: { id: string; nickname: string };
  items: OrderLineDto[];
  deliveryPhotoUrl: string | null;
  payment: { status: 'awaiting_slip' | 'slip_uploaded' | 'confirmed' | 'not_received'; amountSatang: number; qrPayload: string | null; promptpayId: string | null; promptpayName: string | null; method: string; instructions: string | null; hasSlip: boolean; confirmedAt: string | null } | null;
  /** Market handover in person: where and when the two sides meet (no slot, no photo). */
  meet: { place: string; at: string | null } | null;
  review: { rating: number; text: string | null; reply: string | null; photoUrls: string[] } | null;
  chatOpen: boolean;
  /** Who is looking: lets the client pick buyer vs seller actions */
  viewerRole: 'buyer' | 'seller' | 'admin';
};

export type ChatMessageDto = { id: string; senderId: string; text: string; photoUrl: string | null; sentAt: string; readAt: string | null; mine: boolean };
export type FoodOrderChatDto = {
  id: string;
  number: number;
  shopName: string;
  otherName: string;
  viewerRole: 'buyer' | 'seller';
  status: OrderStatus;
  itemSummary: string;
  lastMessage: { text: string; photo: boolean; sentAt: string; mine: boolean };
  /** Messages from the other side I have not opened yet. */
  unread: number;
};

export type ListingDto = {
  id: string;
  kind: 'used' | 'preorder';
  title: string;
  description: string | null;
  category: string;
  condition: ListingCondition | null;
  priceSatang: number;
  qty: number;
  photoUrls: string[];
  pickup: Zone[];
  closeAt: string | null;
  deliverAt: string | null;
  status: 'active' | 'pending' | 'sold' | 'closed' | 'hidden';
  interestCount: number;
  isFavorited: boolean;
  seller: { id: string; nickname: string; verified: Verified };
  createdAt: string;
  /** The price the seller agreed with me in chat, when it differs from the listed price. */
  myPriceSatang?: number | null;
};

export type SalesSummaryDto = {
  range: 'today' | '7d' | 'all';
  totals: { orders: number; paidSatang: number; outstandingSatang: number; gpSatang: number; netSatang: number };
  topItems: { name: string; qty: number; salesSatang: number }[];
  chase: { orderId: string; number: number; buyer: string; totalSatang: number; paymentStatus: string; droppedAt: string | null }[];
  orders: { items: OrderDto[]; page: number; pageSize: number; total: number };
};

export type Paged<T> = { items: T[]; page: number; pageSize: number; total: number };

// ───────── services (Gowabi-style) and community board (Pantip-style) ─────────

export const SERVICE_CATEGORIES = ['ac', 'maid', 'swim', 'ot', 'trainer'] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const servicePackageInput = z.object({
  name: z.string().trim().min(1, 'กรุณาตั้งชื่อแพ็กเกจ').max(60),
  minutes: z.number().int().min(15).max(600),
  priceSatang: z.number().int().min(0).max(10_000_000),
});

export const serviceShopBody = z.object({
  name: z.string().trim().min(1, 'กรุณาตั้งชื่อร้านบริการ').max(40),
  category: z.enum(SERVICE_CATEGORIES),
  photoUrl: z.string().min(1, 'ใส่รูปก่อน').max(300),
  description: z.string().trim().max(300).nullish(),
  packages: z.array(servicePackageInput).min(1, 'เพิ่มแพ็กเกจอย่างน้อย 1 แพ็กเกจ').max(12),
});
export type ServiceShopBody = z.input<typeof serviceShopBody>;

export type ServicePackageDto = { id: string; name: string; minutes: number; priceSatang: number };
export type ProviderCardDto = {
  id: string;
  name: string;
  category: ServiceCategory;
  photoUrl: string | null;
  description: string | null;
  owner: { id: string; nickname: string };
  rating: { avg: number; count: number } | null;
  packages: ServicePackageDto[];
};

export const bookingBody = z.object({
  packageId: z.uuid(),
  /** Start of the slot, ISO time. */
  startAt: z.coerce.date(),
  note: z.string().trim().max(200).nullish(),
});
export type BookingBody = z.input<typeof bookingBody>;

export type BookingStatus = 'pending' | 'confirmed' | 'done' | 'cancelled' | 'declined';
export type BookingDto = {
  id: string;
  number: number;
  status: BookingStatus;
  startAt: string;
  minutes: number;
  priceSatang: number;
  packageName: string;
  note: string | null;
  provider: { id: string; name: string; ownerId: string };
  buyer: { id: string; nickname: string };
  createdAt: string;
};

export const POST_TAGS = ['q', 'news', 'lost', 'rev', 'act'] as const;
export type PostTag = (typeof POST_TAGS)[number];

/** Board photos must be files this app stored through POST /uploads, never outside links. */
export const BOARD_PHOTO_URL = /^\/files\/public\/[\w-]+\.[a-z0-9]+$/;
const boardPhotos = z.array(z.string().max(300).regex(BOARD_PHOTO_URL, 'รูปต้องอัปโหลดผ่านแอป')).max(4).default([]);
export const postBody = z.object({
  tag: z.enum(POST_TAGS),
  title: z.string().trim().min(1, 'ใส่หัวข้อก่อน').max(120),
  body: z.string().trim().max(5000).default(''),
  photoUrls: boardPhotos,
});
/** A board reply: text, photos or both. */
export const commentBody = z
  .object({ parentId: z.uuid().optional(), body: z.string().trim().max(2000).default(''), photoUrls: boardPhotos })
  .refine((c) => c.body.length > 0 || c.photoUrls.length > 0, { message: 'พิมพ์ข้อความหรือแนบรูปก่อน', path: ['body'] });
/** Editing a reply changes its text only; its photos stay. */
export const commentEditBody = z.object({ body: z.string().trim().max(2000) });
/** A chat message (market / service threads). */
export const messageBody = z.object({ body: z.string().trim().min(1).max(2000) });

export type PostCardDto = {
  id: string;
  tag: PostTag;
  title: string;
  body: string;
  photoUrls: string[];
  author: { id: string; nickname: string };
  createdAt: string;
  likes: number;
  liked: boolean;
  comments: number;
  /** Set when the author changed the post after posting it. */
  editedAt: string | null;
};
/** A removed reply keeps its place (and its replies) but comes back with an empty body and no photos. */
export type CommentDto = { id: string; n: number; body: string; photoUrls: string[]; author: { id: string; nickname: string }; createdAt: string; editedAt: string | null; deleted: boolean };
export type PostDetailDto = PostCardDto & { commentList: (CommentDto & { replies: CommentDto[] })[] };

// ───────── marketplace chat ─────────

export type ThreadDto = {
  id: string;
  kind: 'market' | 'service';
  about: string;
  other: { id: string; nickname: string };
  last: { body: string; at: string; photo: boolean; mine: boolean } | null;
  /** Messages from the other side I have not opened yet. */
  unread: number;
};
/** Header of a market/service conversation: who it is with and what it is about. */
export type ThreadInfoDto = {
  id: string;
  kind: 'market' | 'service';
  role: 'buyer' | 'seller';
  other: { id: string; nickname: string };
  subject: { id: string; title: string; photoUrl: string | null; priceSatang: number | null; status: 'active' | 'pending' | 'sold' | 'closed' | 'hidden'; qty: number };
  /** Market only: the price agreed in this chat, if any. */
  agreedPriceSatang?: number | null;
};
/** Unread chat messages per section, for the footer badges. */
export type UnreadChatsDto = { food: number; market: number; service: number };
export type ThreadMessageDto = { id: string; mine: boolean; body: string; photoUrl: string | null; at: string; readAt: string | null; offerSatang?: number | null; offerFromBuyer?: boolean | null };
