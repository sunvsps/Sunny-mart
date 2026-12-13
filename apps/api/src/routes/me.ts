import { BUILDINGS, maskPhone, type Me } from '@sunnymart/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { Condo, User } from '../db.js';
import { audit } from '../lib/audit.js';

export const toMe = (u: User & { condo: Condo }): Me => ({
  id: u.id,
  condoId: u.condoId,
  condoName: u.condo.name,
  nickname: u.nickname,
  room: u.room,
  building: u.building,
  role: u.role,
  status: u.status,
  phoneMasked: maskPhone(u.phoneLast4),
});

const updateMeBody = z.object({
  nickname: z.string().trim().min(1).max(30).optional(),
  room: z.string().trim().min(1).max(12).optional(),
  building: z.enum(BUILDINGS).optional(),
});

export const meRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app.deps;

  app.get('/me', { preHandler: app.authenticate }, async (req) => {
    const user = await db.user.findUniqueOrThrow({ where: { id: req.user!.id }, include: { condo: true } });
    return toMe(user);
  });

  app.patch('/me', { preHandler: app.authenticate }, async (req) => {
    const body = updateMeBody.parse(req.body);
    const before = req.user!;
    const user = await db.user.update({ where: { id: before.id }, data: body, include: { condo: true } });
    await audit(db, {
      condoId: user.condoId,
      actorId: user.id,
      action: 'user.update_profile',
      targetType: 'user',
      targetId: user.id,
      before: { nickname: before.nickname, room: before.room, building: before.building },
      after: body,
      ip: req.ip,
    });
    return toMe(user);
  });
};
