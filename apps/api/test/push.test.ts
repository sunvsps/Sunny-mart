import type { PushPayload } from '@sunnymart/shared';
import { expect, it } from 'vitest';
import { pushesSettled } from '../src/lib/notifications.js';
import { isPushEndpoint, payloadFor, type PushResult, type PushSender, type PushTarget } from '../src/lib/push.js';
import { resident, setupApp } from './helpers.js';

class FakePush implements PushSender {
  readonly publicKey = 'BTestPublicKey-0123456789abcdefghij';
  sent: { endpoint: string; payload: PushPayload }[] = [];
  gone = new Set<string>();
  async send(t: PushTarget, payload: PushPayload): Promise<PushResult> {
    if (this.gone.has(t.endpoint)) return 'gone';
    this.sent.push({ endpoint: t.endpoint, payload });
    return 'sent';
  }
}

const keys = { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' };
const endpoint = (n: number) => `https://fcm.googleapis.com/fcm/send/device-${n}`;

it('only accepts endpoints of real push services', () => {
  expect(isPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
  expect(isPushEndpoint('https://web.push.apple.com/QGx')).toBe(true);
  expect(isPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
  expect(isPushEndpoint('https://wns2-par02p.notify.windows.com/w/?token=x')).toBe(true);
  expect(isPushEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
  expect(isPushEndpoint('https://fcm.googleapis.com:8443/x')).toBe(false);
  expect(isPushEndpoint('https://evil.example/fcm.googleapis.com')).toBe(false);
  expect(isPushEndpoint('https://push.apple.com.evil.example/x')).toBe(false);
});

it('builds payloads with the level and one tag per order', () => {
  const p = payloadFor({ id: 'n1', kind: 'order_pay_requested', title: 'จ่ายเงินได้เลย', body: 'x'.repeat(400), href: '/order/o1' });
  expect(p).toMatchObject({ level: 'urgent', tag: '/order/o1', href: '/order/o1', renotify: true });
  expect(p.body.length).toBe(300);
  expect(payloadFor({ id: 'n2', kind: 'post_comment', title: 't', body: 'b', href: null })).toMatchObject({ level: 'silent', href: '/notifications', tag: 'post_comment' });
});

it('subscribes devices and pushes each notification once it is committed', async () => {
  const push = new FakePush();
  const { app, db } = await setupApp({ push });
  try {
    const a = await resident(app, '0811111111', 'Provider'),
      b = await resident(app, '0822222222', 'Buyer');
    expect((await a.call('GET', '/push/key')).json()).toEqual({ publicKey: push.publicKey });
    expect((await app.inject({ method: 'GET', url: '/push/key' })).statusCode).toBe(401);
    expect((await a.call('POST', '/push/subscribe', { endpoint: 'https://evil.example/x', keys })).statusCode).toBe(400);
    expect((await a.call('POST', '/push/subscribe', { endpoint: endpoint(1), keys })).statusCode).toBe(200);
    expect((await a.call('POST', '/push/subscribe', { endpoint: endpoint(1), keys })).statusCode).toBe(200); // idempotent
    expect((await b.call('POST', '/push/subscribe', { endpoint: endpoint(2), keys })).statusCode).toBe(200);
    expect(await db.pushSubscription.count()).toBe(2);

    // Test push reaches only the caller's devices.
    expect((await a.call('POST', '/push/test')).json()).toEqual({ sent: 1 });
    expect(push.sent.map((s) => s.endpoint)).toEqual([endpoint(1)]);
    push.sent = [];

    // Two bookings race for the same slot: one rolls back, so the provider is rung exactly once.
    const p = (await a.call('PUT', '/my/service', { name: 'Swim', category: 'swim', photoUrl: '/files/public/a.jpg', packages: [{ name: 'Private', minutes: 60, priceSatang: 50000 }] })).json();
    const slot = { packageId: p.packages[0].id, startAt: new Date(Date.now() + 86400000).toISOString() };
    await Promise.all([b.call('POST', '/bookings', slot), b.call('POST', '/bookings', slot)]);
    await pushesSettled();
    expect(push.sent).toEqual([{ endpoint: endpoint(1), payload: expect.objectContaining({ kind: 'booking_new', level: 'urgent', href: '/svc/mine' }) }]);
    push.sent = [];

    // A status change made outside a transaction is pushed straight away.
    const booking = (await b.call('GET', '/my/bookings?scope=buyer')).json()[0];
    await a.call('POST', '/bookings/' + booking.id, { status: 'confirmed' });
    await pushesSettled();
    expect(push.sent).toEqual([{ endpoint: endpoint(2), payload: expect.objectContaining({ kind: 'booking_update', level: 'normal' }) }]);
    push.sent = [];

    // Chat: every message reaches the phone, but a quick follow-up does not ring again.
    const t = (await b.call('POST', '/threads', { kind: 'service', subjectId: p.id })).json();
    await b.call('POST', '/threads/' + t.id, { body: 'Hello' });
    await b.call('POST', '/threads/' + t.id, { body: 'Are you free?' });
    await pushesSettled();
    expect(push.sent.map((s) => [s.payload.body, s.payload.renotify])).toEqual([['Hello', true], ['Are you free?', false]]);
    expect(new Set(push.sent.map((s) => s.payload.tag)).size).toBe(1);
    push.sent = [];

    // A device the push service says is gone is forgotten.
    push.gone.add(endpoint(1));
    expect((await a.call('POST', '/push/test')).json()).toEqual({ sent: 0 });
    expect(await db.pushSubscription.count({ where: { endpoint: endpoint(1) } })).toBe(0);

    // Unsubscribe removes only your own device.
    await a.call('POST', '/push/unsubscribe', { endpoint: endpoint(2) });
    expect(await db.pushSubscription.count({ where: { endpoint: endpoint(2) } })).toBe(1);
    await b.call('POST', '/push/unsubscribe', { endpoint: endpoint(2) });
    expect(await db.pushSubscription.count()).toBe(0);
  } finally {
    await app.close();
    await db.$disconnect();
  }
});

it('turns push off cleanly without VAPID keys', async () => {
  const { app, db } = await setupApp();
  try {
    const a = await resident(app, '0811111111', 'A');
    expect((await a.call('GET', '/push/key')).json()).toEqual({ publicKey: null });
    expect((await a.call('POST', '/push/subscribe', { endpoint: endpoint(1), keys })).statusCode).toBe(400);
    expect((await a.call('POST', '/push/test')).json()).toEqual({ sent: 0 });
  } finally {
    await app.close();
    await db.$disconnect();
  }
});
