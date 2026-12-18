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

/** An uploaded photo nobody points at yet may still be on its way into a form: leave it alone this long. */
export const ORPHAN_PHOTO_GRACE_MS = 24 * 3600_000;
const PUBLIC_KEY_RE = 'public/[A-Za-z0-9_-]+\\.(jpg|png|webp|heic)';

/**
 * Every `public/...` photo key that some row still points at. Scans every text, text[] and json column
 * of the app's tables, so a photo column added later is protected without touching this job.
 */
export async function referencedPublicPhotos(db: Db) {
  const columns = await db.$queryRaw<{ table: string; column: string }[]>`
    SELECT c.table_name AS "table", c.column_name AS "column"
    FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
    WHERE c.table_schema = current_schema()
      AND (c.data_type IN ('text', 'character varying', 'json', 'jsonb') OR (c.data_type = 'ARRAY' AND c.udt_name IN ('_text', '_varchar')))
      AND c.table_name <> '_prisma_migrations'`;
  const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;
  const used = new Set<string>();
  for (const { table, column } of columns) {
    const rows = await db.$queryRawUnsafe<{ key: string }[]>(
      `SELECT DISTINCT (regexp_matches(${quote(column)}::text, $1, 'g'))[1] AS key FROM ${quote(table)} WHERE ${quote(column)}::text LIKE '%public/%'`,
      `(${PUBLIC_KEY_RE})`,
    );
    for (const row of rows) used.add(row.key);
  }
  return used;
}

/**
 * Deletes public photos (listing, menu, shop, profile, board) that no row uses any more: a listing or post that was deleted,
 * a photo removed or replaced in an edit, or an upload whose form was never sent. Runs a few times a day.
 */
export async function purgeOrphanPublicPhotos(deps: { db: Db; storage: Storage; log: FastifyBaseLogger }, now = new Date(), limit = 500) {
  const { db, storage, log } = deps;
  const cutoff = now.getTime() - ORPHAN_PHOTO_GRACE_MS;
  const used = await referencedPublicPhotos(db);
  const candidates: string[] = [];
  for await (const file of storage.listPublic()) {
    if (file.modifiedAt.getTime() <= cutoff && !used.has(file.key)) candidates.push(file.key);
    if (candidates.length >= limit) break;
  }
  if (!candidates.length) return 0;
  // Look again just before deleting, in case a form saved one of them while the files were being listed.
  const stillUsed = await referencedPublicPhotos(db);
  let removed = 0;
  for (const key of candidates) {
    if (stillUsed.has(key)) continue;
    await storage.remove(key);
    removed++;
  }
  if (removed) log.info({ orphanPhotosDeleted: removed }, 'unused public photos purged');
  return removed;
}
