import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { badRequest } from '../lib/errors.js';
import { isPushEndpoint, type Pusher } from '../lib/push.js';

const base64url = z.string().regex(/^[\w-]+=*$/).max(200);
const subscribeBody = z.object({
  endpoint: z.string().url().max(1000).refine(isPushEndpoint, 'push service not supported'),
  keys: z.object({ p256dh: base64url, auth: base64url }),
});
/** Enough for a phone, a tablet and a few browsers; the oldest go first. */
const MAX_DEVICES = 10;

/** Web Push: let a browser subscribe this user's device, and send it a test message. */
export const pushRoutes = (pusher: Pusher): FastifyPluginAsync => async (app) => {
  const { db, push } = app.deps;
  app.addHook('preHandler', app.authenticate);

  app.get('/push/key', async () => ({ publicKey: push.publicKey }));

  app.post('/push/subscribe', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    if (!push.publicKey) throw badRequest('push_disabled', 'ระบบแจ้งเตือนยังไม่เปิดใช้งาน');
    const { endpoint, keys } = subscribeBody.parse(req.body);
    const userId = req.user!.id;
    // The same browser signing in as someone else moves to that account.
    await db.pushSubscription.upsert({
      where: { endpoint },
      create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
      update: { userId, p256dh: keys.p256dh, auth: keys.auth, lastSeenAt: new Date() },
    });
    const extra = await db.pushSubscription.findMany({ where: { userId }, orderBy: { lastSeenAt: 'desc' }, skip: MAX_DEVICES, select: { id: true } });
    if (extra.length) await db.pushSubscription.deleteMany({ where: { id: { in: extra.map((x) => x.id) } } });
    return { ok: true };
  });

  app.post('/push/unsubscribe', async (req) => {
    const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(req.body);
    await db.pushSubscription.deleteMany({ where: { endpoint, userId: req.user!.id } });
    return { ok: true };
  });

  app.post('/push/test', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const sent = await pusher.toUser(req.user!.id, {
      id: null,
      kind: 'test',
      level: 'urgent',
      title: 'ทดสอบการแจ้งเตือน',
      body: 'ถ้าเห็นข้อความนี้และได้ยินเสียง แปลว่าเครื่องนี้พร้อมรับออเดอร์แล้ว',
      href: '/me/notification-settings',
      tag: 'test',
      renotify: true,
    });
    return { sent };
  });
};
