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
