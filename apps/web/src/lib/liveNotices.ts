import { formatBaht, notificationLevel, type OrderDto, type UnreadChatsDto } from '@sunnymart/shared';
import type { Notice } from './hooks';
import type { NotificationRow } from './inbox';

/**
 * Turns two consecutive polls into heads-up notices. Pure so it can be unit-tested;
 * the first poll of a session is only a baseline (prev === null) and never notifies.
 */

const nameOf = (o: OrderDto) => o.shop?.name ?? o.listing?.title ?? `ออเดอร์ #${o.number}`;
const orderHref = (o: Pick<OrderDto, 'id'>) => `/order/${o.id}`;
/** A food shop, or a neighbour selling an item (matches the API's wording). */
const who = (o: Pick<OrderDto, 'listing'>) => (o.listing ? 'ผู้ขาย' : 'ร้าน');
const place = (o: OrderDto) => `ตึก ${o.zone}${o.slot ? ` ช่อง ${o.slot}` : ''}`;

/** Buyer side: steps of orders that are still in progress. */
export function buyerStepNotices(prev: OrderDto[] | null, next: OrderDto[]): { notices: Notice[]; gone: string[] } {
  if (!prev) return { notices: [], gone: [] };
  const before = new Map(prev.map((o) => [o.id, o]));
  const notices: Notice[] = [];
  for (const o of next) {
    const p = before.get(o.id);
    if (!p) continue; // an order the buyer just placed
    const href = orderHref(o);
    if (p.status === 'pending' && o.status === 'accepted') {
      notices.push({ title: `${who(o)}รับออเดอร์แล้ว`, body: `${nameOf(o)}${o.prepMinutes ? ` · ประมาณ ${o.prepMinutes} นาที` : ''}`, href, level: 'normal' });
    } else if (p.status !== 'dropped' && o.status === 'dropped') {
      notices.push({ title: o.payRequestedAt ? `${who(o)}วางของแล้ว จ่ายเงินได้เลย` : `${who(o)}วางของแล้ว`, body: `${nameOf(o)} · ${place(o)}`, href, level: 'urgent' });
    } else if (!p.payRequestedAt && o.payRequestedAt) {
      notices.push({ title: `${who(o)}ขอให้ชำระเงิน`, body: `${nameOf(o)} · ${formatBaht(o.totalSatang)}`, href, level: 'urgent' });
    }
    if (p.payment?.status !== 'not_received' && o.payment?.status === 'not_received') {
      notices.push({ title: `${who(o)}แจ้งว่ายอดยังไม่เข้า`, body: `${nameOf(o)} · ตรวจสอบแล้วส่งสลิปใหม่`, href, level: 'normal' });
    }
  }
  const still = new Set(next.map((o) => o.id));
  return { notices, gone: prev.filter((o) => !still.has(o.id)).map((o) => o.id) };
}

/** Buyer side: an order left the in-progress list; say how it ended. Buyers who cancelled themselves get nothing. */
export function finishedNotice(o: OrderDto): Notice | null {
  const href = orderHref(o);
  if (o.status === 'completed') return { title: 'ออเดอร์สำเร็จ', body: `${nameOf(o)} · ${who(o)}ยืนยันรับเงินแล้ว`, href, level: 'silent' };
  if (o.status === 'rejected') return { title: `${who(o)}ปฏิเสธออเดอร์`, body: `${nameOf(o)}${o.cancelReason ? ` · ${o.cancelReason}` : ''}`, href, level: 'normal' };
  if (o.status === 'cancelled' && o.cancelReason !== 'ลูกค้ายกเลิก') return { title: 'ออเดอร์ถูกยกเลิก', body: `${nameOf(o)}${o.cancelReason ? ` · ${o.cancelReason}` : ''}`, href, level: 'normal' };
  return null;
}

/**
 * Seller side: orders waiting to be accepted that were not there last time.
 * `known` is null until the first look, which only records what is already waiting.
 */
export function sellerNewNotices(known: Set<string> | null, waiting: OrderDto[]): Notice[] {
  if (!known) return [];
  return waiting
    .filter((o) => !known.has(o.id))
    .map((o) => o.listing
      ? { title: 'มีคนสั่งซื้อของคุณ', body: `${o.listing.title} · ${o.buyer.nickname} · ${formatBaht(o.totalSatang)}`, href: orderHref(o), level: 'urgent' as const }
      : { title: 'ออเดอร์มาแล้ว', body: `#${o.number} · ${o.buyer.nickname} · ${formatBaht(o.totalSatang)}`, href: orderHref(o), level: 'urgent' as const });
}

const CHAT_SECTIONS = [
  ['food', 'แชทอาหาร', '/food/chat'],
  ['market', 'แชทซื้อขาย', '/market/chat'],
  ['service', 'แชทบริการ', '/svc/chat'],
] as const;

/** New unread chat messages per section, unless the user is already looking at that section's chats. */
export function chatNotices(prev: UnreadChatsDto | null, next: UnreadChatsDto, path: string): Notice[] {
  if (!prev) return [];
  return CHAT_SECTIONS.filter(([k, , href]) => next[k] > prev[k] && !path.startsWith(href) && !(k === 'food' && /^\/order\/[^/]+\/chat$/.test(path)))
    .map(([k, label, href]) => ({ title: 'มีข้อความใหม่', body: `${label} · ยังไม่อ่าน ${next[k]} ข้อความ`, href, level: 'normal' as const }));
}

/** Seller side: a buyer uploaded a slip on an order waiting for payment. */
export function sellerSlipNotices(prev: OrderDto[] | null, next: OrderDto[]): Notice[] {
  if (!prev) return [];
  const before = new Map(prev.map((o) => [o.id, o]));
  return next
    .filter((o) => o.payment?.status === 'slip_uploaded' && before.has(o.id) && before.get(o.id)!.payment?.status !== 'slip_uploaded')
    .map((o) => ({ title: 'ลูกค้าส่งสลิปแล้ว', body: `#${o.number} · ${formatBaht(o.totalSatang)} · ตรวจสลิปได้เลย`, href: orderHref(o), level: 'normal' as const }));
}


/** Kinds already announced from order polling (or chat polling), so they are not shown twice. */
const COVERED_BY_ORDERS = new Set([
  'order_new', 'order_accepted', 'order_rejected', 'order_dropped',
  'order_pay_requested', 'payment_slip', 'payment_confirmed', 'payment_not_received',
  'chat_message',
]);

/** Unread notifications that arrived since the last poll. */
export function notificationNotices(prevIds: Set<string> | null, rows: Pick<NotificationRow, 'id' | 'kind' | 'title' | 'body' | 'href' | 'readAt'>[]): (Notice & { id: string })[] {
  if (!prevIds) return [];
  return rows
    .filter((n) => !n.readAt && !prevIds.has(n.id) && !COVERED_BY_ORDERS.has(n.kind))
    .map((n) => ({ id: n.id, title: n.title, body: n.body, href: n.href ?? '/notifications', level: notificationLevel(n.kind) }));
}
