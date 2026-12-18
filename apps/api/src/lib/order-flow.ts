import { promptPayPayload } from '@sunnymart/shared';
import type { Db, Prisma } from '../db.js';
import type { OrderFull } from './order-dto.js';

type Tx = Prisma.TransactionClient | Db;

export const CHAT_TTL_MS = 12 * 3600_000;
/** Slips are kept 3 months after the order ends (signup consent), then deleted by runJobs. */
export const RETAIN_MS = 90 * 24 * 3600_000;
export const SHOP_ACCEPT_TIMEOUT_MS = 15 * 60_000;
export const UNPAID_CANCEL_AFTER_MS = 2 * 3600_000;
export const STRIKES_TO_SUSPEND = 2;

/** Mark an order as finished: starts the 12h chat countdown and the 3-month slip retention clock. */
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
type PaymentInfo = { method: 'promptpay' | 'bank'; promptpayId: string | null; promptpayName?: string | null; bankName?: string | null; bankAccountName?: string | null; bankAccountNo?: string | null };

export async function ensurePayment(tx: Tx, order: Pick<OrderFull, 'id' | 'totalSatang'>, info: PaymentInfo) {
  const existing = await tx.payment.findUnique({ where: { orderId: order.id } });
  if (existing) return existing;
  if (order.totalSatang <= 0) return freePayment(tx, order.id);
  if (info.method === 'promptpay' && (!info.promptpayId || !info.promptpayName)) throw new Error('กรุณาตั้งค่า PromptPay และชื่อผู้รับเงิน');
  if (info.method === 'bank' && (!info.bankName || !info.bankAccountName || !info.bankAccountNo)) throw new Error('กรุณาตั้งค่าบัญชีธนาคารให้ครบ');
  return tx.payment.create({
    data: {
      orderId: order.id,
      amountSatang: order.totalSatang,
      method: info.method,
      qrPayload: info.method === 'promptpay' && info.promptpayId ? promptPayPayload(info.promptpayId, order.totalSatang) : null,
      promptpayName: info.method === 'promptpay' ? info.promptpayName : null,
      promptpayId: info.method === 'promptpay' ? info.promptpayId : null,
      bankName: info.method === 'bank' ? info.bankName : null,
      bankAccountName: info.method === 'bank' ? info.bankAccountName : null,
      bankAccountNo: info.method === 'bank' ? info.bankAccountNo : null,
    },
  });
}

/**
 * A free order (฿0, e.g. "น้ำเปล่าฟรี") has nothing to pay: its payment is settled from the start,
 * so the order completes once handed over and the buyer is never asked for a ฿0 transfer or slip.
 */
export async function freePayment(tx: Tx, orderId: string) {
  const now = new Date();
  return tx.payment.upsert({
    where: { orderId },
    create: { orderId, amountSatang: 0, method: 'external', status: 'confirmed', confirmedAt: now },
    update: { amountSatang: 0, qrPayload: null, status: 'confirmed', confirmedAt: now },
  });
}
