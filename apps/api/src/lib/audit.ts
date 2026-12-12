import type { Db, Prisma } from '../db.js';

export type AuditEntry = {
  condoId?: string | null;
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  reason?: string;
  ip?: string;
};

/**
 * Append an audit entry. Never put chat text, OTP codes or full phone numbers in before/after.
 * Pass a transaction client to keep the audit row atomic with the change it records.
 */
export async function audit(db: Pick<Db, 'auditLog'>, entry: AuditEntry) {
  await db.auditLog.create({ data: entry });
}
