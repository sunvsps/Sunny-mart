import type { OrderDto, Zone } from '@sunnymart/shared';
import type { Prisma, User } from '../db.js';

export const orderInclude = {
  shop: { select: { id: true, name: true, mode: true, ownerId: true, owner: { select: { id: true, nickname: true } } } },
  listing: { select: { id: true, title: true, kind: true, photoUrls: true, sellerId: true, seller: { select: { id: true, nickname: true } } } },
  round: { select: { id: true, name: true, deliverAt: true } },
  buyer: { select: { id: true, nickname: true, building: true, room: true } },
  items: true,
  deliveryPhoto: true,
  payment: true,
  review: true,
} satisfies Prisma.OrderInclude;
export type OrderFull = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export const sellerIdOf = (o: OrderFull) => o.shop?.ownerId ?? o.listing?.sellerId ?? '';

export function viewerRole(o: OrderFull, user: Pick<User, 'id' | 'role'>): OrderDto['viewerRole'] | null {
  if (o.buyerId === user.id) return 'buyer';
  if (sellerIdOf(o) === user.id) return 'seller';
  if (user.role === 'admin') return 'admin';
  return null;
}

export function toOrderDto(o: OrderFull, role: OrderDto['viewerRole'], now = new Date(), decrypt?: (value: string) => string): OrderDto {
  const seller = o.shop?.owner ?? o.listing?.seller ?? { id: '', nickname: '' };
  const chatOpen = !o.endedAt || o.endedAt.getTime() + 12 * 3600_000 > now.getTime();
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    checkoutId: o.checkoutId,
    zone: o.zone as Zone,
    slot: o.slot,
    note: o.note,
    prepMinutes: o.prepMinutes,
    subtotalSatang: o.subtotalSatang,
    gpSatang: o.gpSatang,
    totalSatang: o.totalSatang,
    cancelReason: o.cancelReason,
    placedAt: o.placedAt.toISOString(),
    acceptedAt: o.acceptedAt?.toISOString() ?? null,
    droppedAt: o.droppedAt?.toISOString() ?? null,
    payRequestedAt: o.payRequestedAt?.toISOString() ?? null,
    completedAt: o.completedAt?.toISOString() ?? null,
    cancelledAt: o.cancelledAt?.toISOString() ?? null,
    readyBy: o.acceptedAt && o.prepMinutes ? new Date(o.acceptedAt.getTime() + o.prepMinutes * 60_000).toISOString() : null,
    shop: o.shop ? { id: o.shop.id, name: o.shop.name, mode: o.shop.mode } : null,
    listing: o.listing ? { id: o.listing.id, title: o.listing.title, kind: o.listing.kind, photoUrl: o.listing.photoUrls[0] ?? null } : null,
    round: o.round ? { id: o.round.id, name: o.round.name, deliverAt: o.round.deliverAt.toISOString() } : null,
    buyer: o.buyer,
    seller,
    items: o.items.map((i) => ({
      name: i.name,
      qty: i.qty,
      unitPriceSatang: i.unitPriceSatang,
      options: i.options as OrderDto['items'][number]['options'],
      note: i.note,
    })),
    deliveryPhotoUrl: o.deliveryPhoto ? `/orders/${o.id}/photo` : null,
    payment: o.payment
      ? {
          status: o.payment.status,
          amountSatang: o.payment.amountSatang,
          qrPayload: o.payment.qrPayload,
          promptpayId: o.payment.promptpayId,
          promptpayName: o.payment.promptpayName,
          method: o.payment.method === 'bank' ? 'bank_transfer' : o.payment.method,
          instructions: o.payment.instructions?.startsWith('v1:') && decrypt
            ? decrypt(o.payment.instructions)
            : o.payment.instructions ?? (o.payment.method === 'bank'
              ? `โอนเข้าธนาคาร ${o.payment.bankName ?? ''}\nชื่อบัญชี ${o.payment.bankAccountName ?? ''}\nเลขที่บัญชี ${o.payment.bankAccountNo ?? ''}`.trim()
              : null),
          hasSlip: !!o.payment.slipKeyEnc,
          confirmedAt: o.payment.confirmedAt?.toISOString() ?? null,
        }
      : null,
    meet: o.handover === 'meet' && o.meetPlace ? { place: o.meetPlace, at: o.meetAt } : null,
    review: o.review ? { rating: o.review.rating, text: o.review.text, reply: o.review.reply, photoUrls: o.review.photoUrls } : null,
    chatOpen,
    viewerRole: role,
  };
}
