import type { FastifyBaseLogger } from 'fastify';
import type { Db } from './db.js';
import { audit } from './lib/audit.js';
import { notify } from './lib/notifications.js';
import { SHOP_ACCEPT_TIMEOUT_MS, endOrder } from './lib/order-flow.js';
import type { FieldCipher } from './lib/crypto.js';
import type { Storage } from './lib/storage.js';

/**
 * Housekeeping, run every minute by the API process (single instance during the pilot).
 * Each job is idempotent so a missed or doubled run is harmless.
 */
export async function runJobs(deps: { db: Db; storage: Storage; cipher: FieldCipher; log: FastifyBaseLogger }, now = new Date()) {
  const { db, storage, cipher, log } = deps;

  // 1. Shop didn't accept within 15 minutes → cancel (decision #13).
  const stale = await db.order.findMany({
    where: { status: 'pending', placedAt: { lt: new Date(now.getTime() - SHOP_ACCEPT_TIMEOUT_MS) } },
    select: { id: true, condoId: true, buyerId: true, shop: { select: { ownerId: true } }, listing: { select: { sellerId: true } } },
  });
  for (const o of stale) {
    if (!await endOrder(db, o.id, { status: 'cancelled', cancelReason: 'ร้านไม่ได้รับออเดอร์ภายใน 15 นาที', cancelledAt: now }, 'pending')) continue;
    await audit(db, { condoId: o.condoId, action: 'order.auto_cancel', targetType: 'order', targetId: o.id, after: { status: 'cancelled' } });
    await notify(db, { userId: o.buyerId, kind: 'order_auto_cancelled', title: 'ออเดอร์ถูกยกเลิก', body: 'ร้านไม่รับออเดอร์ภายในเวลาที่กำหนด', href: '/order/' + o.id });
  }

  // 2. Rounds past their cut-off stop taking orders.
  const closed = await db.round.updateMany({ where: { status: 'open', cutAt: { lte: now } }, data: { status: 'closed' } });

  // 3. Chat is hard-deleted 12h after the order ends (decision #16).
  const expiredChats = await db.chatMessage.findMany({ where: { expiresAt: { lte: now } }, select: { id: true, photoKey: true } });
  for (const chat of expiredChats) if (chat.photoKey) await storage.remove(chat.photoKey);
  const chats = await db.chatMessage.deleteMany({ where: { id: { in: expiredChats.map((x) => x.id) } } });

  // 4. Slips are deleted 1 year after the order ends (decision #15).
  const expiredSlips = await db.payment.findMany({ where: { retainUntil: { lte: now }, slipKeyEnc: { not: null } }, select: { id: true, slipKeyEnc: true } });
  for (const p of expiredSlips) {
    await storage.remove(cipher.decrypt(p.slipKeyEnc!).split('|')[0]!);
    await db.payment.update({ where: { id: p.id }, data: { slipKeyEnc: null } });
  }

  // 5. Audit log rows past 1 year, OTP challenges past 1 day, dead sessions.
  const audits = await db.auditLog.deleteMany({ where: { at: { lt: new Date(now.getTime() - 366 * 86400_000) } } });
  await db.otpChallenge.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 86400_000) } } });
  await db.session.deleteMany({ where: { expiresAt: { lt: now } } });

  const summary = { autoCancelled: stale.length, roundsClosed: closed.count, chatsDeleted: chats.count, slipsDeleted: expiredSlips.length, auditPurged: audits.count };
  if (Object.values(summary).some((v) => v > 0)) log.info(summary, 'jobs ran');
  return summary;
}
