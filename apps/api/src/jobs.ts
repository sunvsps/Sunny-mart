import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from './db.js';
import type { FieldCipher } from './lib/crypto.js';
import type { Storage } from './lib/storage.js';
import { CHAT_TTL_MS } from './lib/order-flow.js';

/**
 * Housekeeping, run every minute by the API process (single instance during the pilot).
 * Each job is idempotent so a missed or doubled run is harmless.
 */
export async function runJobs(deps: { db: Db; storage: Storage; cipher: FieldCipher; log: FastifyBaseLogger }, now = new Date()) {
  const { db, storage, cipher, log } = deps;

  // 1. Rounds past their cut-off stop taking orders.
  const closed = await db.round.updateMany({ where: { status: 'open', cutAt: { lte: now } }, data: { status: 'closed' } });

  // 2. Chat is hard-deleted 12h after the order ends (decision #16).
  const expiredChats = await db.chatMessage.findMany({ where: { expiresAt: { lte: now } }, select: { id: true, photoKey: true } });
  for (const chat of expiredChats) if (chat.photoKey) await storage.remove(chat.photoKey);
  const chats = await db.chatMessage.deleteMany({ where: { id: { in: expiredChats.map((x) => x.id) } } });

  // 3. Slips are deleted 3 months after the order ends (decision #15, shortened from 1 year).
  const expiredSlips = await db.payment.findMany({ where: { retainUntil: { lte: now }, slipKeyEnc: { not: null } }, select: { id: true, slipKeyEnc: true } });
  for (const p of expiredSlips) {
    await storage.remove(cipher.decrypt(p.slipKeyEnc!).split('|')[0]!);
    await db.payment.update({ where: { id: p.id }, data: { slipKeyEnc: null } });
  }

  // 4. Audit log rows past 1 year, OTP challenges past 1 day, dead sessions.
  const audits = await db.auditLog.deleteMany({ where: { at: { lt: new Date(now.getTime() - 366 * 86400_000) } } });
  await db.otpChallenge.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 86400_000) } } });
  await db.session.deleteMany({ where: { expiresAt: { lt: now } } });

  // 5. Deleted profiles: what was kept against fraud (phone, room, bank, strike link) goes after 1 year,
  //    as agreed in the signup consent. Their deletion snapshot left with the audit purge above.
  const stale = await db.user.findMany({
    where: { status: 'deleted', deletedAt: { lt: new Date(now.getTime() - 365 * 86400_000) }, OR: [{ phoneEnc: { not: null } }, { bankAccountEnc: { not: null } }, { room: { not: '' } }] },
    select: { id: true },
    take: 100,
  });
  for (const u of stale) {
    await db.user.update({
      where: { id: u.id },
      data: { phoneEnc: null, phoneLast4: null, phoneHash: `deleted:${randomUUID()}`, bankName: null, bankAccountName: null, bankAccountEnc: null, room: '', unpaidStrikes: 0 },
    });
  }

  const summary = { roundsClosed: closed.count, chatsDeleted: chats.count, slipsDeleted: expiredSlips.length, auditPurged: audits.count, deletedProfilesPurged: stale.length };
  if (Object.values(summary).some((v) => v > 0)) log.info(summary, 'jobs ran');
  return summary;
}

/** Remove up to 100 delivery photos per sweep, 12h after their orders completed. */
export async function purgeExpiredDeliveryPhotos(deps: { db: Db; storage: Storage; log: FastifyBaseLogger }, now = new Date()) {
  const { db, storage, log } = deps;
  const expired = await db.deliveryPhoto.findMany({
    where: { order: { status: 'completed', endedAt: { lte: new Date(now.getTime() - CHAT_TTL_MS) } } },
    select: { id: true, photoUrl: true },
    orderBy: { takenAt: 'asc' },
    take: 100,
  });
  for (const photo of expired) {
    await storage.remove(photo.photoUrl);
    await db.deliveryPhoto.delete({ where: { id: photo.id } });
  }
  if (expired.length) log.info({ deliveryPhotosDeleted: expired.length }, 'expired delivery evidence purged');
  return expired.length;
}
