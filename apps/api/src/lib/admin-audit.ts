import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Db, Prisma } from '../db.js';
import { audit } from './audit.js';

export const reasonSchema = z.object({ reason: z.string().trim().min(3, 'กรุณาบอกเหตุผลอย่างน้อย 3 ตัวอักษร (จะถูกบันทึกไว้)').max(200) });

export const adminName = (req: FastifyRequest) => req.adminIdentity!.username;

/** Every admin action is written with the admin login that did it (admin logins have no User row). */
export function adminAudit(
  db: Pick<Db, 'auditLog'> | Prisma.TransactionClient,
  req: FastifyRequest,
  condoId: string,
  entry: { action: string; targetType: string; targetId?: string | null; before?: Prisma.InputJsonObject; after?: Prisma.InputJsonObject; reason?: string },
) {
  return audit(db, {
    condoId,
    actorId: null,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId ?? null,
    before: entry.before,
    after: { ...(entry.after ?? {}), adminUsername: adminName(req) },
    reason: entry.reason,
    ip: req.ip,
  });
}

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  q: z.string().trim().max(80).default(''),
});
export const PAGE_SIZE = 25;
export const paging = (page: number) => ({ skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE });
