import { bookingBody, commentBody, postBody, serviceShopBody } from '@sunnymart/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { notify } from '../lib/notifications.js';
import { audit } from '../lib/audit.js';

const person = { select: { id: true, nickname: true } };
const idOf = (params: unknown) => z.object({ id: z.string() }).parse(params).id;
const bookingInclude = { buyer: person, provider: { select: { id: true, name: true, ownerId: true } } };
const channel = z.enum(['service', 'market']);
export const neighbourhoodRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app.deps;
  app.addHook('preHandler', async (req) => {
    if (req.method === 'GET' && ['/services', '/posts', '/posts/:id'].includes(req.routeOptions.url ?? '')) await app.browseAuthenticate(req);
    else await app.authenticate(req);
  });
  app.get('/services', async (req) => {
    const rows = await db.provider.findMany({ where: { owner: { condoId: req.user?.condoId ?? app.deps.env.DEFAULT_CONDO_ID, status: 'active' } }, include: { owner: person, packages: true } });
    return rows.map((p) => ({ ...p, owner: { id: p.owner.id, nickname: p.owner.nickname }, rating: null }));
  });
  app.get('/notifications', async (req) => {
    return db.notification.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' }, take: 50 });
  });
  app.post('/notifications/read', async (req) => {
    const body = z.object({ id: z.uuid().optional() }).parse(req.body ?? {});
    await db.notification.updateMany({ where: { userId: req.user!.id, ...(body.id ? { id: body.id } : {}) }, data: { readAt: new Date() } });
    return { ok: true };
  });
  app.put('/my/service', async (req) => {
    const { packages, ...fields } = serviceShopBody.parse(req.body);
    if (!/^\/files\/public\/[\w.-]+$/.test(fields.photoUrl)) throw badRequest('photo', 'กรุณาอัปโหลดรูป');
    const ownerId = req.user!.id;
    return db.provider.upsert({
      where: { ownerId },
      create: { ownerId, ...fields, packages: { create: packages } },
      update: { ...fields, packages: { deleteMany: {}, create: packages } },
      include: { packages: true },
    });
  });
  app.post('/bookings', async (req) => {
    const { packageId, startAt, note } = bookingBody.parse(req.body);
    const { id: buyerId, condoId } = req.user!;
    if (startAt <= new Date()) throw badRequest('past', 'เลือกเวลาในอนาคต');
    return db.$transaction(async (tx) => {
      const p = await tx.servicePackage.findFirst({
        where: { id: packageId, provider: { owner: { condoId, status: 'active' } } },
        include: { provider: true },
      });
      if (!p || p.provider.ownerId === buyerId) throw notFound();
      const { providerId, priceSatang, minutes, name: packageName } = p;
      const endAt = new Date(startAt.getTime() + minutes * 60000);
      // Serialize overlapping requests for the same provider.
      await tx.$queryRaw`SELECT id FROM "Provider" WHERE id = ${providerId}::uuid FOR UPDATE`;
      if (await tx.booking.findFirst({ where: { providerId, status: { in: ['pending', 'confirmed'] }, startAt: { lt: endAt }, endAt: { gt: startAt } } }))
        throw conflict('occupied', 'ช่วงเวลานี้มีคนจองแล้ว');
      const booking = await tx.booking.create({ data: { providerId, buyerId, priceSatang, minutes, packageName, startAt, endAt, note }, include: bookingInclude });
      await notify(tx, { userId: p.provider.ownerId, kind: 'booking_new', title: 'มีคำขอจองบริการใหม่', body: packageName + ' มีลูกบ้านส่งคำขอจอง', href: '/svc/mine' });
      return booking;
    });
  });
  app.get('/my/bookings', async (req) => {
    const { scope } = z.object({ scope: z.enum(['buyer', 'seller']) }).parse(req.query);
    const { id, condoId } = req.user!;
    return db.booking.findMany({
      where: { provider: { owner: { condoId } }, ...(scope === 'buyer' ? { buyerId: id } : { provider: { ownerId: id } }) },
      include: bookingInclude,
      orderBy: { startAt: 'desc' },
    });
  });
  app.post('/bookings/:id', async (req) => {
    const { status } = z.object({ status: z.enum(['confirmed', 'declined', 'done', 'cancelled']) }).parse(req.body);
    const who = req.user!.id;
    const result = await db.booking.updateMany({
      where: {
        id: idOf(req.params),
        ...(status === 'cancelled'
          ? { buyerId: who, status: { in: ['pending', 'confirmed'] } }
          : { provider: { ownerId: who }, status: status === 'done' ? 'confirmed' : 'pending' }),
      },
      data: { status },
    });
    if (!result.count) throw conflict('state', 'ไม่สามารถเปลี่ยนสถานะได้');
    const changed = await db.booking.findUniqueOrThrow({ where: { id: idOf(req.params) } });
    if (changed.buyerId !== who) await notify(db, { userId: changed.buyerId, kind: 'booking_update', title: 'อัปเดตการจองบริการ', body: 'สถานะการจอง: ' + changed.status, href: '/svc/booking/' + changed.id });
    return { ok: true };
  });

  app.post('/posts', async (req) => db.post.create({ data: { ...postBody.parse(req.body), authorId: req.user!.id } }));
  app.put('/posts/:id', async (req) => {
    const id = idOf(req.params);
    const body = postBody.parse(req.body);
    const before = await db.post.findFirst({ where: { id, authorId: req.user!.id, deletedAt: null } });
    if (!before) throw notFound();
    const post = await db.post.update({ where: { id }, data: body });
    await audit(db, {
      condoId: req.user!.condoId,
      actorId: req.user!.id,
      action: 'post.update',
      targetType: 'post',
      targetId: id,
      before: { title: before.title, tag: before.tag },
      after: { title: post.title, tag: post.tag },
      ip: req.ip,
    });
    return post;
  });
  app.delete('/posts/:id', async (req) => {
    const id = idOf(req.params);
    const before = await db.post.findFirst({ where: { id, authorId: req.user!.id, deletedAt: null } });
    if (!before) throw notFound();
    await db.$transaction(async (tx) => {
      await tx.post.update({ where: { id }, data: { deletedAt: new Date() } });
      await audit(tx, {
        condoId: req.user!.condoId,
        actorId: req.user!.id,
        action: 'post.delete',
        targetType: 'post',
        targetId: id,
        before: { title: before.title, tag: before.tag },
        after: { deleted: true },
        ip: req.ip,
      });
    });
    return { ok: true };
  });
  const postInclude = (userId?: string) => ({
    author: person,
    likes: { where: { userId: userId ?? '00000000-0000-0000-0000-000000000000' }, select: { userId: true } },
    _count: { select: { likes: true, comments: true } },
  });
  const counts = (p: { likes: unknown[]; _count: { likes: number; comments: number } }) => ({
    liked: !!p.likes.length,
    likes: p._count.likes,
    comments: p._count.comments,
  });
  const visible = (condoId: string) => ({ author: { condoId, status: 'active' as const } });
  app.get('/posts', async (req) => {
    const { sort, limit } = z
      .object({ sort: z.enum(['hot', 'new']).default('new'), limit: z.coerce.number().int().min(1).max(100).default(100) })
      .parse(req.query);
    const rows = await db.post.findMany({
      where: { deletedAt: null, ...visible(req.user?.condoId ?? app.deps.env.DEFAULT_CONDO_ID) },
      include: postInclude(req.user?.id),
      orderBy: sort === 'hot' ? [{ likes: { _count: 'desc' } }, { comments: { _count: 'desc' } }, { createdAt: 'desc' }] : { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((p) => ({ ...p, ...counts(p) }));
  });
  app.get('/posts/:id', async (req) => {
    const p = await db.post.findFirst({
      where: { id: idOf(req.params), deletedAt: null, ...visible(req.user?.condoId ?? app.deps.env.DEFAULT_CONDO_ID) },
      include: { ...postInclude(req.user?.id), comments: { where: { parentId: null }, include: { author: person, replies: { include: { author: person }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } },
    });
    if (!p) throw notFound();
    return { ...p, ...counts(p), commentList: p.comments.map((c, i) => ({ ...c, n: i + 1, replies: c.replies.map((reply, index) => ({ ...reply, n: index + 1 })) })) };
  });
  app.post('/posts/:id/comments', async (req) => {
    const postId = idOf(req.params);
    if (!(await db.post.findFirst({ where: { id: postId, deletedAt: null, ...visible(req.user!.condoId) } }))) throw notFound();
    const post = await db.post.findUniqueOrThrow({ where: { id: postId } });
    const fields = commentBody.parse(req.body);
    if (fields.parentId && !await db.comment.findFirst({ where: { id: fields.parentId, postId, parentId: null }, select: { id: true } })) {
      throw badRequest('parent', 'ไม่พบความคิดเห็นหลักในกระทู้นี้');
    }
    const comment = await db.comment.create({ data: { postId, authorId: req.user!.id, ...fields } });
    if (post.authorId !== req.user!.id) await notify(db, { userId: post.authorId, kind: 'post_comment', title: 'มีความคิดเห็นใหม่', body: 'มีคนตอบกระทู้ของคุณ', href: `/board/${postId}` });
    return comment;
  });
  app.put('/posts/:id/like', async (req) => {
    const postId = idOf(req.params),
      userId = req.user!.id;
    if (!(await db.post.findFirst({ where: { id: postId, deletedAt: null, ...visible(req.user!.condoId) } }))) throw notFound();
    const { liked } = z.object({ liked: z.boolean() }).parse(req.body);
    if (liked) await db.postLike.upsert({ where: { postId_userId: { postId, userId } }, create: { postId, userId }, update: {} });
    else await db.postLike.deleteMany({ where: { postId, userId } });
    return { liked };
  });

  app.post('/threads', async (req) => {
    const { kind, subjectId } = z.object({ kind: channel, subjectId: z.uuid() }).parse(req.body);
    const { id: buyerId, condoId } = req.user!;
    const item = kind === 'market' ? await db.listing.findFirst({ where: { id: subjectId, condoId, status: 'active', seller: { status: 'active' } } }) : null;
    const provider = kind === 'service' ? await db.provider.findFirst({ where: { id: subjectId, owner: { condoId, status: 'active' } } }) : null;
    const sellerId = item?.sellerId ?? provider?.ownerId;
    if (!sellerId || sellerId === buyerId) throw notFound();
    return db.conversation.upsert({
      where: { kind_subjectId_buyerId: { kind, subjectId, buyerId } },
      create: { kind, subjectId, buyerId, sellerId, about: item?.title ?? provider!.name },
      update: {},
      select: { id: true },
    });
  });
  const participant = (id: string, condoId: string) => ({
    OR: [{ buyerId: id }, { sellerId: id }],
    buyer: { condoId, status: 'active' as const },
    seller: { condoId, status: 'active' as const },
  });
  /** Messages sent to `userId` that they have not opened yet. */
  const unreadFor = (userId: string) => ({
    readAt: null,
    OR: [
      { fromBuyer: false, conversation: { buyerId: userId } },
      { fromBuyer: true, conversation: { sellerId: userId } },
    ],
  });
  /** Unread chat counts for the footer: food order chats, market and service conversations. */
  app.get('/chats/unread', async (req) => {
    const { id, condoId } = req.user!;
    const now = new Date();
    const [food, market, service] = await Promise.all([
      db.chatMessage.count({
        where: {
          senderId: { not: id },
          readAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          order: { shopId: { not: null }, OR: [{ buyerId: id }, { shop: { ownerId: id } }] },
        },
      }),
      ...(['market', 'service'] as const).map((kind) =>
        db.directMessage.count({ where: { ...unreadFor(id), conversation: { kind, ...participant(id, condoId) } } }),
      ),
    ]);
    return { food, market, service };
  });
  app.get('/threads', async (req) => {
    const { kind } = z.object({ kind: channel }).parse(req.query);
    const { id, condoId } = req.user!;
    const rows = await db.conversation.findMany({
      where: { kind, ...participant(id, condoId) },
      include: { buyer: person, seller: person, messages: { orderBy: { at: 'desc' }, take: 1 } },
      orderBy: { updatedAt: 'desc' },
    });
    const unread = await db.directMessage.groupBy({
      by: ['conversationId'],
      where: { conversationId: { in: rows.map((t) => t.id) }, ...unreadFor(id) },
      _count: { _all: true },
    });
    const unreadOf = new Map(unread.map((u) => [u.conversationId, u._count._all]));
    return rows.map((t) => ({
      id: t.id,
      kind,
      about: t.about,
      other: t.buyerId === id ? t.seller : t.buyer,
      last: t.messages[0] ? { body: t.messages[0].body, at: t.messages[0].at } : null,
      unread: unreadOf.get(t.id) ?? 0,
    }));
  });
  app.get('/threads/:id', async (req) => {
    const { id, condoId } = req.user!;
    const t = await db.conversation.findFirst({
      where: { id: idOf(req.params), ...participant(id, condoId) },
      include: { messages: { orderBy: { at: 'asc' } } },
    });
    if (!t) throw notFound();
    // Opening the conversation reads what the other side sent.
    await db.directMessage.updateMany({ where: { conversationId: t.id, fromBuyer: t.buyerId !== id, readAt: null }, data: { readAt: new Date() } });
    return t.messages.map((m) => ({ id: m.id, body: m.body, at: m.at, mine: m.fromBuyer === (t.buyerId === id) }));
  });
  app.post('/threads/:id', async (req) => {
    const { id, condoId } = req.user!;
    const t = await db.conversation.findFirst({ where: { id: idOf(req.params), ...participant(id, condoId) } });
    if (!t) throw notFound();
    const { body } = commentBody.parse(req.body);
    await db.conversation.update({
      where: { id: t.id },
      data: { updatedAt: new Date(), messages: { create: { fromBuyer: t.buyerId === id, body } } },
    });
    return { ok: true };
  });
};
