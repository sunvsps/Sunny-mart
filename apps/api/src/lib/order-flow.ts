import { promptPayPayload } from '@sunnymart/shared';
import type { Db, Prisma } from '../db.js';
import type { OrderFull } from './order-dto.js';

type Tx = Prisma.TransactionClient | Db;

export const CHAT_TTL_MS = 12 * 3600_000;
export const RETAIN_MS = 365 * 24 * 3600_000;
export const SHOP_ACCEPT_TIMEOUT_MS = 15 * 60_000;
export const UNPAID_CANCEL_AFTER_MS = 2 * 3600_000;
export const STRIKES_TO_SUSPEND = 2;

/** Mark an order as finished: starts the 12h chat countdown and the 1-year slip retention clock. */
export async function endOrder(tx: Tx, orderId: string, data: Prisma.OrderUpdateManyMutationInput, expected?: OrderFull['status']) {
  const endedAt = new Date();
  const order = await tx.order.updateMany({ where: { id: orderId, status: expected }, data: { ...data, endedAt } });
  if (!order.count) return false;
  await tx.chatMessage.updateMany({ where: { orderId }, data: { expiresAt: new Date(endedAt.getTime() + CHAT_TTL_MS) } });
  await tx.payment.updateMany({ where: { orderId }, data: { retainUntil: new Date(endedAt.getTime() + RETAIN_MS) } });
  return true;
}

/** An order is complete once it was dropped AND the seller confirmed the money. */
export async function maybeComplete(tx: Tx, orderId: string) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { payment: true } });
  if (o.status === 'dropped' && o.payment?.status === 'confirmed') {
    await endOrder(tx, orderId, { status: 'completed', completedAt: new Date() });
    return true;
  }
  return false;
}

/** Creates the payment row with the seller's PromptPay QR for the exact amount. */
export async function ensurePayment(tx: Tx, order: Pick<OrderFull, 'id' | 'totalSatang'>, promptpayId: string) {
  const existing = await tx.payment.findUnique({ where: { orderId: order.id } });
  if (existing) return existing;
  return tx.payment.create({
    data: { orderId: order.id, amountSatang: order.totalSatang, qrPayload: promptPayPayload(promptpayId, order.totalSatang) },
  });
}
