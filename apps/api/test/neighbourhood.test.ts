import { it, expect } from 'vitest';
import { resident, setupApp } from './helpers.js';
it('keeps chat private, serializes bookings, and supports condo discussions', async () => {
  const { app, db } = await setupApp();
  try {
    const a = await resident(app, '0811111111', 'Shop'),
      b = await resident(app, '0822222222', 'Buyer'),
      c = await resident(app, '0833333333', 'Other');
    const p = (
      await a.call('PUT', '/my/service', {
        name: 'Swim',
        category: 'swim',
        photoUrl: '/files/public/a.jpg',
        packages: [{ name: 'Private', minutes: 60, priceSatang: 50000 }],
      })
    ).json();
    const slot = { packageId: p.packages[0].id, startAt: new Date(Date.now() + 86400000).toISOString() };
    const results = await Promise.all([b.call('POST', '/bookings', slot), b.call('POST', '/bookings', slot)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const booking = (await b.call('GET', '/my/bookings?scope=buyer')).json()[0];
    expect((await b.call('POST', '/bookings/' + booking.id, { status: 'confirmed' })).statusCode).toBe(409);
    expect((await a.call('POST', '/bookings/' + booking.id, { status: 'confirmed' })).statusCode).toBe(200);
    const t = (await b.call('POST', '/threads', { kind: 'service', subjectId: p.id })).json();
    const path = '/threads/' + t.id;
    expect((await b.call('POST', path, { body: 'Hello' })).statusCode).toBe(200);
    // The provider has one unread message until they open the conversation; the sender has none.
    expect((await a.call('GET', '/chats/unread')).json()).toEqual({ food: 0, market: 0, service: 1 });
    expect((await a.call('GET', '/threads?kind=service')).json()[0]).toMatchObject({ unread: 1 });
    expect((await b.call('GET', '/chats/unread')).json()).toMatchObject({ service: 0 });
    expect((await a.call('GET', path)).json()[0]).toMatchObject({ mine: false, body: 'Hello' });
    expect((await a.call('GET', '/chats/unread')).json()).toMatchObject({ service: 0 });
    // The sender sees the message as read once the other side opened it.
    expect((await b.call('GET', path)).json()[0]).toMatchObject({ mine: true, readAt: expect.any(String), photoUrl: null });
    // Header: who the chat is with and what it is about.
    expect((await b.call('GET', path + '/info')).json()).toMatchObject({ kind: 'service', role: 'buyer', other: { nickname: 'Shop' }, subject: { title: 'Swim' } });
    expect((await c.call('GET', path + '/info')).statusCode).toBe(404);
    // Photos: sent as a message, readable only by the two people in the chat.
    const photo = (await a.upload(path + '/photo')).json();
    expect(photo).toMatchObject({ mine: true, body: '', readAt: null });
    expect((await b.call('GET', photo.photoUrl)).statusCode).toBe(200);
    expect((await c.call('GET', photo.photoUrl)).statusCode).toBe(404);
    expect((await b.call('GET', '/threads?kind=service')).json()[0]).toMatchObject({ unread: 1, last: { photo: true, mine: false } });
    expect((await c.call('GET', path)).statusCode).toBe(404);
    const post = (await a.call('POST', '/posts', { tag: 'q', title: 'Pool?' })).json();
    await c.call('POST', '/posts/' + post.id + '/comments', { body: 'Open' });
    await b.call('PUT', '/posts/' + post.id + '/like', { liked: true });
    expect((await b.call('GET', '/posts/' + post.id)).json()).toMatchObject({ comments: 1, likes: 1, liked: true });
    expect((await a.call('GET', '/notifications')).json().some((n: { kind: string }) => n.kind === 'post_comment')).toBe(true);
    expect((await b.call('POST', '/reports', { postId: post.id, reason: 'other', detail: 'Please review' })).statusCode).toBe(201);
  } finally {
    await app.close();
    await db.$disconnect();
  }
});

it('lets a post author take photos off a post by editing it', async () => {
  const { app, db } = await setupApp();
  try {
    const a = await resident(app, '0811111111', 'Author'),
      b = await resident(app, '0822222222', 'Other');
    const photos = ['/files/public/1.jpg', '/files/public/2.jpg', '/files/public/3.jpg'];
    const post = (await a.call('POST', '/posts', { tag: 'q', title: 'Lost cat', photoUrls: photos })).json();
    expect((await a.call('GET', '/posts/' + post.id)).json().photoUrls).toEqual(photos);

    const one = await a.call('PUT', '/posts/' + post.id, { tag: 'q', title: 'Lost cat', photoUrls: [photos[0], photos[2]] });
    expect(one.statusCode).toBe(200);
    expect((await b.call('GET', '/posts/' + post.id)).json().photoUrls).toEqual([photos[0], photos[2]]);

    await a.call('PUT', '/posts/' + post.id, { tag: 'q', title: 'Lost cat', photoUrls: [] });
    expect((await b.call('GET', '/posts/' + post.id)).json().photoUrls).toEqual([]);

    // Only the author can edit.
    expect((await b.call('PUT', '/posts/' + post.id, { tag: 'q', title: 'Lost cat', photoUrls: photos })).statusCode).toBe(404);
  } finally {
    await app.close();
    await db.$disconnect();
  }
});

it('removes a deleted post everywhere and keeps what it said in the audit log', async () => {
  const { app, db } = await setupApp();
  try {
    const a = await resident(app, '0811111111', 'Author'),
      b = await resident(app, '0822222222', 'Other');
    const post = (await a.call('POST', '/posts', { tag: 'q', title: 'Gym hours?', body: 'When does it open?' })).json();
    const path = '/posts/' + post.id;
    // Only the author can delete.
    expect((await b.call('DELETE', path)).statusCode).toBe(404);
    expect((await a.call('DELETE', path)).statusCode).toBe(200);
    expect((await a.call('DELETE', path)).statusCode).toBe(404);
    expect((await b.call('GET', path)).statusCode).toBe(404);
    expect((await b.call('GET', '/posts')).json()).toEqual([]);
    expect((await b.call('POST', path + '/comments', { body: 'Hi' })).statusCode).toBe(404);
    expect((await b.call('PUT', path + '/like', { liked: true })).statusCode).toBe(404);
    expect((await b.call('POST', '/reports', { postId: post.id, reason: 'other' })).statusCode).toBe(404);
    const log = await db.auditLog.findFirst({ where: { action: 'post.delete', targetId: post.id } });
    expect(log?.before).toMatchObject({ title: 'Gym hours?', body: 'When does it open?' });
  } finally {
    await app.close();
    await db.$disconnect();
  }
});

it('marks edits, accepts only uploaded photos, and allows photo-only replies', async () => {
  const { app, db } = await setupApp();
  try {
    const a = await resident(app, '0811111111', 'Author'),
      b = await resident(app, '0822222222', 'Other');
    expect((await a.call('POST', '/posts', { tag: 'q', title: 'Spy', photoUrls: ['https://evil.example/pixel.gif'] })).statusCode).toBe(400);
    expect((await a.call('POST', '/posts', { tag: 'q', title: 'Up', photoUrls: ['/files/public/../private/x.jpg'] })).statusCode).toBe(400);
    const post = (await a.call('POST', '/posts', { tag: 'q', title: 'Pool' })).json();
    const path = '/posts/' + post.id;
    expect((await b.call('GET', path)).json().editedAt).toBeNull();
    // Saving without changes is not an edit.
    await a.call('PUT', path, { tag: 'q', title: 'Pool' });
    expect((await b.call('GET', path)).json().editedAt).toBeNull();
    await a.call('PUT', path, { tag: 'q', title: 'Pool closed', body: 'Until Friday' });
    expect((await b.call('GET', path)).json()).toMatchObject({ title: 'Pool closed', editedAt: expect.any(String) });
    const log = await db.auditLog.findFirst({ where: { action: 'post.update', targetId: post.id } });
    expect(log).toMatchObject({ before: { title: 'Pool', body: '' }, after: { title: 'Pool closed', body: 'Until Friday' } });
    expect((await a.call('PUT', path, { tag: 'q', title: 'Pool closed', photoUrls: ['https://evil.example/x.jpg'] })).statusCode).toBe(400);

    expect((await b.call('POST', path + '/comments', { body: '' })).statusCode).toBe(400);
    expect((await b.call('POST', path + '/comments', { body: '', photoUrls: ['/files/public/abc.jpg'] })).statusCode).toBe(200);
    expect((await b.call('GET', path)).json().commentList[0]).toMatchObject({ body: '', photoUrls: ['/files/public/abc.jpg'] });
  } finally {
    await app.close();
    await db.$disconnect();
  }
});

it('lets people edit and remove their own replies, and tells the person replied to', async () => {
  const { app, db } = await setupApp();
  try {
    const a = await resident(app, '0811111111', 'Author'),
      b = await resident(app, '0822222222', 'Commenter'),
      c = await resident(app, '0833333333', 'Replier');
    const post = (await a.call('POST', '/posts', { tag: 'q', title: 'Parking' })).json();
    const path = '/posts/' + post.id;
    const top = (await b.call('POST', path + '/comments', { body: 'Level 2 is full' })).json();
    await c.call('POST', path + '/comments', { body: 'Try level 3', parentId: top.id });
    const kinds = async (who: typeof a) => (await who.call('GET', '/notifications')).json().map((n: { kind: string }) => n.kind);
    expect(await kinds(b)).toContain('comment_reply');
    expect((await kinds(a)).filter((k: string) => k === 'post_comment')).toHaveLength(2);

    const one = path + '/comments/' + top.id;
    expect((await c.call('PUT', one, { body: 'Hacked' })).statusCode).toBe(404);
    expect((await b.call('PUT', one, { body: 'Level 2 is full until 6pm' })).statusCode).toBe(200);
    let detail = (await a.call('GET', path)).json();
    expect(detail.commentList[0]).toMatchObject({ body: 'Level 2 is full until 6pm', editedAt: expect.any(String), deleted: false, author: { id: b.me.id } });

    expect((await c.call('DELETE', one)).statusCode).toBe(404);
    expect((await b.call('DELETE', one)).statusCode).toBe(200);
    detail = (await a.call('GET', path)).json();
    // The removed reply keeps its place and its replies, without its words.
    expect(detail.commentList[0]).toMatchObject({ n: 1, body: '', photoUrls: [], deleted: true });
    expect(detail.commentList[0].replies[0]).toMatchObject({ body: 'Try level 3', deleted: false });
    expect(detail.comments).toBe(1);
    expect((await b.call('PUT', one, { body: 'Back' })).statusCode).toBe(404);
    expect((await c.call('POST', path + '/comments', { body: 'Hello?', parentId: top.id })).statusCode).toBe(400);
    expect(await db.auditLog.count({ where: { action: { in: ['comment.update', 'comment.delete'] }, targetId: top.id } })).toBe(2);
  } finally {
    await app.close();
    await db.$disconnect();
  }
});

it('searches, filters and pages the board on the server', async () => {
  const { app, db } = await setupApp();
  try {
    const a = await resident(app, '0811111111', 'Author');
    for (const [tag, title] of [['q', 'Pool hours'], ['lost', 'Lost keys'], ['news', 'Pool cleaning'], ['q', 'Gym']] as const) await a.call('POST', '/posts', { tag, title });
    const titles = async (query: string) => (await a.call('GET', '/posts?' + query)).json().map((p: { title: string }) => p.title);
    expect(await titles('q=pool')).toEqual(['Pool cleaning', 'Pool hours']);
    expect(await titles('tag=lost')).toEqual(['Lost keys']);
    expect(await titles('limit=2')).toEqual(['Gym', 'Pool cleaning']);
    expect(await titles('limit=2&offset=2')).toEqual(['Lost keys', 'Pool hours']);
    // Five new posts in ten minutes is the most one resident can start.
    await a.call('POST', '/posts', { tag: 'q', title: 'Fifth' });
    expect((await a.call('POST', '/posts', { tag: 'q', title: 'Sixth' })).statusCode).toBe(429);
    // Another resident on the same Wi-Fi (same IP) can still post.
    const b = await resident(app, '0822222222', 'Neighbour');
    expect((await b.call('POST', '/posts', { tag: 'q', title: 'Mine' })).statusCode).toBe(200);
  } finally {
    await app.close();
    await db.$disconnect();
  }
});

it('lets the admin console hide a reported post', async () => {
  const ctx = await setupApp();
  try {
    const a = await resident(ctx.app, '0811111111', 'Author'),
      b = await resident(ctx.app, '0822222222', 'Reporter');
    const post = (await a.call('POST', '/posts', { tag: 'q', title: 'Rude post', body: 'Something rude' })).json();
    await b.call('POST', '/reports', { postId: post.id, reason: 'other' });
    const login = await ctx.app.inject({ method: 'POST', url: '/auth/admin/login', payload: { username: ctx.env.ADMIN_USERNAME, password: ctx.env.ADMIN_PASSWORD } });
    const headers = { authorization: `Bearer ${login.json().accessToken}` };
    const reports = (await ctx.app.inject({ method: 'GET', url: '/admin/reports', headers })).json();
    expect(reports[0].post).toMatchObject({ id: post.id, title: 'Rude post', deletedAt: null });
    const url = '/admin/posts/' + post.id + '/hide';
    expect((await b.call('POST', url, { reason: 'Breaks rules' })).statusCode).toBe(401);
    expect((await ctx.app.inject({ method: 'POST', url, headers, payload: { reason: '' } })).statusCode).toBe(400);
    expect((await ctx.app.inject({ method: 'POST', url, headers, payload: { reason: 'Breaks rules' } })).statusCode).toBe(200);
    expect((await b.call('GET', '/posts/' + post.id)).statusCode).toBe(404);
    const log = await ctx.db.auditLog.findFirst({ where: { action: 'admin.post_hide', targetId: post.id } });
    expect(log).toMatchObject({ reason: 'Breaks rules', before: { body: 'Something rude' }, after: { adminUsername: ctx.env.ADMIN_USERNAME } });
  } finally {
    await ctx.app.close();
    await ctx.db.$disconnect();
  }
});
