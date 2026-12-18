import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { runJobs } from '../src/jobs.js';
import { resident, setupApp } from './helpers.js';

let ctx: Awaited<ReturnType<typeof setupApp>>;
beforeEach(async () => {
  if (ctx) {
    await ctx.app.close();
    await ctx.db.$disconnect();
  }
  ctx = await setupApp();
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.$disconnect();
});

const shopBody = { name: 'ครัวป้าแดง', category: 'อาหาร', paymentMethod: 'promptpay', promptpayId: '0812345678', promptpayName: 'ป้าแดง', zones: ['A', 'B'], hours: null, photoUrl: '/files/public/shop.jpg' };
const kaprao = {
  name: 'กะเพราหมูสับ',
  priceSatang: 6500,
  photoUrl: '/files/public/x.jpg',
  section: 'จานเดียว',
  optionGroups: [
    { name: 'ระดับความเผ็ด', required: true, multi: false, options: [{ name: 'ไม่เผ็ด', extraSatang: 0 }, { name: 'เผ็ดมาก', extraSatang: 0 }] },
    { name: 'เพิ่มเติม', required: false, multi: true, options: [{ name: 'ไข่ดาว', extraSatang: 1000 }, { name: 'พิเศษ', extraSatang: 1500 }] },
  ],
};

async function sellerWithMenu(phone = '0811111111') {
  const seller = await resident(ctx.app, phone, 'ป้าแดง', 'B-1201');
  expect((await seller.call('POST', '/my/shop', shopBody)).statusCode).toBe(201);
  const item = (await seller.call('POST', '/my/shop/menu', kaprao)).json();
  return { seller, item };
}
const opt = (item: { optionGroups: { options: { id: string; name: string }[] }[] }, name: string) =>
  item.optionGroups.flatMap((g) => g.options).find((o) => o.name === name)!.id;

describe('seller setup', () => {
  it('opens a shop instantly and adds a menu with option groups', async () => {
    const { seller, item } = await sellerWithMenu();
    const shop = (await seller.call('GET', '/my/shop')).json();
    expect(shop).toMatchObject({ name: 'ครัวป้าแดง', status: 'open', mode: 'now', gpBps: 0 });
    expect(item.optionGroups).toHaveLength(2);
    expect(shop.menu[0].name).toBe('กะเพราหมูสับ');
  });

  it('saves a shop bio and shows it to buyers', async () => {
    const { seller } = await sellerWithMenu();
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    expect((await seller.call('GET', '/my/shop')).json().bio).toBeNull();
    const res = await seller.call('PATCH', '/my/shop', { bio: '  ทำเองทุกวัน ไม่ใส่ผงชูรส  ' });
    expect(res.statusCode).toBe(200);
    expect(res.json().bio).toBe('ทำเองทุกวัน ไม่ใส่ผงชูรส');
    // A patch that leaves bio out keeps it
    await seller.call('PATCH', '/my/shop', { payFirst: true });
    const buyer = await resident(ctx.app, '0822222222', 'มะลิ', 'A-0501');
    expect((await buyer.call('GET', `/shops/${shopId}`)).json().bio).toBe('ทำเองทุกวัน ไม่ใส่ผงชูรส');
    expect((await seller.call('PATCH', '/my/shop', { bio: 'ก'.repeat(301) })).statusCode).toBe(400);
    expect((await seller.call('PATCH', '/my/shop', { bio: '' })).json().bio).toBeNull();
  });

  it('finds a shop by the first 8 characters of its id for short share links', async () => {
    const { seller } = await sellerWithMenu();
    const shopId: string = (await seller.call('GET', '/my/shop')).json().id;
    const guest = (url: string) => ctx.app.inject({ method: 'GET', url });
    const res = await guest(`/shops/by-code/${shopId.slice(0, 8).toUpperCase()}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: shopId });
    const other = shopId.startsWith('0') ? '1' : '0';
    expect((await guest(`/shops/by-code/${other}${shopId.slice(1, 8)}`)).statusCode).toBe(404);
    expect((await guest('/shops/by-code/not-hex!')).statusCode).toBe(400);
  });

  it('warns about banned items until the seller confirms', async () => {
    const { seller } = await sellerWithMenu();
    const beer = { ...kaprao, name: 'เบียร์เย็น ๆ', optionGroups: [] };
    const warn = await seller.call('POST', '/my/shop/menu', beer);
    expect(warn.statusCode).toBe(409);
    expect(warn.json().error.code).toBe('banned_warning');
    expect((await seller.call('POST', '/my/shop/menu', { ...beer, confirmNotBanned: true })).statusCode).toBe(201);
  });

  it('requires a menu photo', async () => {
    const { seller } = await sellerWithMenu();
    const res = await seller.call('POST', '/my/shop/menu', { ...kaprao, photoUrl: '' });
    expect(res.statusCode).toBe(400);
  });
});

describe('order flow: order → accept → drop with photo → slip → confirm', () => {
  it('runs end to end and keeps the money out of the app', async () => {
    const { seller, item } = await sellerWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');

    const checkout = await buyer.call('POST', '/checkout', {
      zone: 'A',
      shops: [{ shopId: (await seller.call('GET', '/my/shop')).json().id, lines: [{ itemId: item.id, qty: 2, optionIds: [opt(item, 'เผ็ดมาก'), opt(item, 'ไข่ดาว')] }] }],
    });
    expect(checkout.statusCode).toBe(201);
    const order = checkout.json().orders[0];
    expect(order).toMatchObject({ status: 'pending', totalSatang: 15000, payment: null });

    // Shop accepts with a prep time.
    const accepted = (await seller.call('POST', `/orders/${order.id}/accept`, { prepMinutes: 15 })).json();
    expect(accepted.status).toBe('accepted');
    expect(accepted.readyBy).toBeTruthy();

    // Buyer can't pay before the drop.
    expect((await buyer.upload(`/orders/${order.id}/slip`)).statusCode).toBe(409);

    // Drop needs a slot number.
    expect((await seller.upload(`/orders/${order.id}/drop`)).statusCode).toBe(400);
    const dropped = (await seller.upload(`/orders/${order.id}/drop`, { slot: '12' })).json();
    expect(dropped).toMatchObject({ status: 'dropped', slot: '12' });
    expect(dropped.payment.qrPayload).toContain('5406150.00');
    expect(dropped.deliveryPhotoUrl).toBe(`/orders/${order.id}/photo`);
    expect((await buyer.call('GET', `/orders/${order.id}/photo`)).statusCode).toBe(200);

    // Slip upload: stored encrypted.
    const slipped = (await buyer.upload(`/orders/${order.id}/slip`)).json();
    expect(slipped.payment.status).toBe('slip_uploaded');
    const stored = [...ctx.storage.files].find(([k]) => k.startsWith('secure/'))!;
    expect(stored[1].includes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(false);
    const slip = await seller.call('GET', `/orders/${order.id}/slip`);
    expect([...slip.rawPayload.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe0]);

    // Seller confirms → completed; chat gets a 12h expiry.
    await buyer.call('POST', `/orders/${order.id}/messages`, { text: 'วางช่องไหนครับ' });
    // The shop sees one unread message until it opens the chat.
    expect((await seller.call('GET', '/chats/unread')).json()).toMatchObject({ food: 1 });
    expect((await seller.call('GET', '/orders/chats')).json()[0]).toMatchObject({ unread: 1 });
    expect((await buyer.call('GET', '/chats/unread')).json()).toMatchObject({ food: 0 });
    await seller.call('GET', `/orders/${order.id}/messages`);
    expect((await seller.call('GET', '/chats/unread')).json()).toMatchObject({ food: 0 });
    // Chat photos are served only to the buyer and the shop of this order.
    const photo = (await buyer.upload(`/orders/${order.id}/messages/photo`)).json();
    expect(photo.photoUrl).toMatch(new RegExp(`^/orders/${order.id}/messages/photos/`));
    expect((await seller.call('GET', photo.photoUrl)).statusCode).toBe(200);
    const stranger = await resident(ctx.app, '0899999999', 'Stranger', 'A-0101');
    expect((await stranger.call('GET', photo.photoUrl)).statusCode).toBe(404);
    expect((await stranger.call('GET', '/files/chat/' + photo.photoUrl.split('/').pop())).statusCode).toBe(404);
    const done = (await seller.call('POST', `/orders/${order.id}/confirm-payment`)).json();
    expect(done.status).toBe('completed');
    const msg = await ctx.db.chatMessage.findFirstOrThrow();
    expect(msg.expiresAt!.getTime() - Date.now()).toBeGreaterThan(11.9 * 3600_000);

    // Review once, shop replies once, and the buyer-facing full review feed is separate from the shop detail preview.
    expect((await buyer.call('POST', `/orders/${order.id}/review`, { rating: 5, text: 'อร่อยมาก' })).statusCode).toBe(201);
    expect((await buyer.call('POST', `/orders/${order.id}/review`, { rating: 4 })).statusCode).toBe(409);
    const [review] = (await seller.call('GET', '/my/reviews')).json();
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    expect((await buyer.call('GET', `/shops/${shopId}/reviews`)).json()).toEqual([
      expect.objectContaining({ rating: 5, text: 'อร่อยมาก', reviewer: 'ซันนี่' }),
    ]);
    expect((await seller.call('POST', `/reviews/${review.id}/reply`, { reply: 'ขอบคุณค่า' })).statusCode).toBe(200);
    expect((await seller.call('POST', `/reviews/${review.id}/reply`, { reply: 'อีกที' })).statusCode).toBe(409);

    // POS summary + CSV.
    const sales = (await seller.call('GET', '/my/sales?range=today')).json();
    expect(sales.totals).toMatchObject({ orders: 1, paidSatang: 15000, outstandingSatang: 0, gpSatang: 0, netSatang: 15000 });
    expect(sales.topItems[0]).toMatchObject({ name: 'กะเพราหมูสับ', qty: 2 });
    const csv = await seller.call('GET', '/my/sales.csv?range=all');
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body).toContain('กะเพราหมูสับ x2');

    // Audit trail covers the money steps.
    const actions = (await ctx.db.auditLog.findMany({ where: { targetId: order.id } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['order.create', 'order.accept', 'order.drop', 'payment.slip_upload', 'payment.confirm']));
  });

  it('splits a multi-shop cart into one order per shop', async () => {
    const a = await sellerWithMenu('0811111111');
    const b = await resident(ctx.app, '0833333333', 'ลุงขนม', 'A-0505');
    await b.call('POST', '/my/shop', { ...shopBody, name: 'ขนมลุง' });
    const cake = (await b.call('POST', '/my/shop/menu', { ...kaprao, name: 'บราวนี่', priceSatang: 4000, optionGroups: [] })).json();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const res = await buyer.call('POST', '/checkout', {
      zone: 'B',
      shops: [
        { shopId: (await a.seller.call('GET', '/my/shop')).json().id, lines: [{ itemId: a.item.id, qty: 1, optionIds: [opt(a.item, 'ไม่เผ็ด')] }] },
        { shopId: (await b.call('GET', '/my/shop')).json().id, lines: [{ itemId: cake.id, qty: 3 }] },
      ],
    });
    const { orders, checkoutId } = res.json();
    expect(orders).toHaveLength(2);
    expect(orders.every((o: { checkoutId: string }) => o.checkoutId === checkoutId)).toBe(true);
    expect(orders.map((o: { totalSatang: number }) => o.totalSatang).sort()).toEqual([12000, 6500]);
  });

  it('refuses an order from your own shop and keeps the rest of the cart unplaced', async () => {
    const own = await sellerWithMenu('0811111111');
    const ownShopId = (await own.seller.call('GET', '/my/shop')).json().id;
    const other = await resident(ctx.app, '0833333333', 'ลุงขนม', 'A-0505');
    await other.call('POST', '/my/shop', { ...shopBody, name: 'ขนมลุง' });
    const cake = (await other.call('POST', '/my/shop/menu', { ...kaprao, name: 'บราวนี่', priceSatang: 4000, optionGroups: [] })).json();
    const otherShopId = (await other.call('GET', '/my/shop')).json().id;
    const ownLine = { shopId: ownShopId, lines: [{ itemId: own.item.id, qty: 1, optionIds: [opt(own.item, 'ไม่เผ็ด')] }] };

    const alone = await own.seller.call('POST', '/checkout', { zone: 'A', shops: [ownLine] });
    expect(alone.statusCode).toBe(400);
    expect(alone.json().error.code).toBe('own_shop');

    // Another shop first in the cart: its order must roll back with the refused one.
    const mixed = await own.seller.call('POST', '/checkout', { zone: 'A', shops: [{ shopId: otherShopId, lines: [{ itemId: cake.id, qty: 1 }] }, ownLine] });
    expect(mixed.statusCode).toBe(400);
    expect(mixed.json().error.code).toBe('own_shop');
    expect(await ctx.db.order.count()).toBe(0);

    // The same owner can still order from someone else's shop.
    const ok = await own.seller.call('POST', '/checkout', { zone: 'A', shops: [{ shopId: otherShopId, lines: [{ itemId: cake.id, qty: 1 }] }] });
    expect(ok.statusCode).toBe(201);
  });

  it('never asks for a ฿0 transfer: a free order completes once handed over', async () => {
    const { seller } = await sellerWithMenu();
    const water = (await seller.call('POST', '/my/shop/menu', { ...kaprao, name: 'น้ำเปล่าฟรี', priceSatang: 0, optionGroups: [] })).json();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    const order = (await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, lines: [{ itemId: water.id, qty: 2 }] }] })).json().orders[0];
    expect(order.totalSatang).toBe(0);
    // One-tap accept: no prep time asked, so the buyer sees no promised ready time.
    const accepted = (await seller.call('POST', `/orders/${order.id}/accept`, {})).json();
    expect(accepted).toMatchObject({ status: 'accepted', prepMinutes: null, readyBy: null });
    const dropped = (await seller.upload(`/orders/${order.id}/drop`, { slot: '5' })).json();
    expect(dropped.status).toBe('completed');
    expect(dropped.payRequestedAt).toBeNull();
    expect(dropped.payment.status).toBe('confirmed');
    expect(dropped.payment.qrPayload ?? null).toBeNull();
    const notes = await ctx.db.notification.findMany({ where: { kind: 'order_pay_requested' } });
    expect(notes).toHaveLength(0);
  });

  it('enforces required options and sold-out items', async () => {
    const { seller, item } = await sellerWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    const noSpice = await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, lines: [{ itemId: item.id, qty: 1 }] }] });
    expect(noSpice.json().error.message).toContain('กรุณาเลือกระดับความเผ็ด');
    await seller.call('POST', `/my/shop/menu/${item.id}/sold-out`, { soldOut: 'today' });
    const sold = await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, lines: [{ itemId: item.id, qty: 1, optionIds: [opt(item, 'ไม่เผ็ด')] }] }] });
    expect(sold.json().error.code).toBe('sold_out');
  });

  it('allows exactly one winner when a buyer cancels as the shop accepts', async () => {
    const { seller, item } = await sellerWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    const order = (await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, lines: [{ itemId: item.id, qty: 1, optionIds: [opt(item, 'ไม่เผ็ด')] }] }] })).json().orders[0];
    const path = '/orders/' + order.id;
    const results = await Promise.all([buyer.call('POST', path + '/cancel', {}), seller.call('POST', path + '/accept', { prepMinutes: 20 })]);
    expect(results.map(r => r.statusCode).sort()).toEqual([200, 409]);
    expect((await buyer.call('GET', path)).json().status).toBe(results[0].statusCode === 200 ? 'cancelled' : 'accepted');
  });

  it('keeps waiting orders open after 15 minutes until the shop responds', async () => {
    const { seller, item } = await sellerWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    const order = (await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, lines: [{ itemId: item.id, qty: 1, optionIds: [opt(item, 'ไม่เผ็ด')] }] }] })).json().orders[0];
    await runJobs({ db: ctx.db, storage: ctx.storage, cipher: ctx.app.deps.cipher, log: ctx.app.log }, new Date(Date.now() + 16 * 60_000));
    expect((await buyer.call('GET', `/orders/${order.id}`)).json()).toMatchObject({ status: 'pending' });
  });

  it('deletes chat 12h after the order ends', async () => {
    const { seller, item } = await sellerWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    const order = (await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, lines: [{ itemId: item.id, qty: 1, optionIds: [opt(item, 'ไม่เผ็ด')] }] }] })).json().orders[0];
    await buyer.call('POST', `/orders/${order.id}/messages`, { text: 'สวัสดีค่ะ' });
    await seller.call('POST', `/orders/${order.id}/reject`, { reason: 'ของหมด' });
    const jobs = { db: ctx.db, storage: ctx.storage, cipher: ctx.app.deps.cipher, log: ctx.app.log };
    await runJobs(jobs, new Date(Date.now() + 11 * 3600_000));
    expect(await ctx.db.chatMessage.count()).toBe(1);
    await runJobs(jobs, new Date(Date.now() + 12.1 * 3600_000));
    expect(await ctx.db.chatMessage.count()).toBe(0);
  });
});

describe('pre-order rounds', () => {
  it('reserves orders without an accept tap, enforces limits, and locks the mode switch', async () => {
    const { seller, item } = await sellerWithMenu();
    await seller.call('POST', '/my/shop/mode', { mode: 'round' });
    const cutAt = new Date(Date.now() + 3600_000).toISOString();
    const deliverAt = new Date(Date.now() + 3 * 3600_000).toISOString();
    const round = (await seller.call('POST', '/my/shop/rounds', { name: 'รอบเที่ยง', cutAt, deliverAt, zones: ['A', 'B'], items: [{ itemId: item.id, limit: 3 }] })).json();
    expect(round.status).toBe('open');

    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    const line = { itemId: item.id, qty: 2, optionIds: [opt(item, 'ไม่เผ็ด')] };
    const first = (await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, roundId: round.id, lines: [line] }] })).json().orders[0];
    expect(first.status).toBe('accepted');
    const over = await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, roundId: round.id, lines: [line] }] });
    expect(over.json().error.message).toContain('เหลือ 1 ที่');

    // Switching back to normal mode is locked while the round has orders.
    expect((await seller.call('POST', '/my/shop/mode', { mode: 'now' })).json().error.code).toBe('mode_locked');

    // Drop does not ask for payment yet; one tap notifies everyone dropped.
    const dropped = (await seller.upload(`/orders/${first.id}/drop`, { slot: '3' })).json();
    expect(dropped.payRequestedAt).toBeNull();
    expect((await seller.call('POST', `/my/shop/rounds/${round.id}/notify-pay`)).json().notified).toBe(1);
    const summary = (await seller.call('GET', `/my/shop/rounds/${round.id}/summary`)).json();
    expect(summary.totals[0]).toEqual({ name: 'กะเพราหมูสับ (ไม่เผ็ด)', qty: 2 });
    expect(summary.counts).toMatchObject({ orders: 1, dropped: 1, payRequested: 1 });
  });
});

describe('admin and privacy', () => {
  it('reveals a full phone only to admins and logs who, when and why', async () => {
    const target = await resident(ctx.app, '0822222222', 'ซันนี่');
    const url = `/admin/users/${target.me.id}/reveal-phone`;
    const payload = { reason: 'ข้อพิพาทออเดอร์ #1' };
    expect((await target.call('POST', url, payload)).statusCode).toBe(401);
    await ctx.db.user.update({ where: { id: target.me.id }, data: { role: 'admin' } });
    expect((await target.call('POST', url, payload)).statusCode).toBe(401);

    const userCount = await ctx.db.user.count();
    const sessionCount = await ctx.db.session.count();
    const badLogin = await ctx.app.inject({
      method: 'POST', url: '/auth/admin/login',
      payload: { username: ctx.env.ADMIN_USERNAME, password: 'wrong-password' },
    });
    expect(badLogin.statusCode).toBe(401);
    const login = await ctx.app.inject({
      method: 'POST', url: '/auth/admin/login',
      payload: { username: ctx.env.ADMIN_USERNAME, password: ctx.env.ADMIN_PASSWORD },
    });
    expect(login.statusCode).toBe(200);
    expect(await ctx.db.user.count()).toBe(userCount);
    expect(await ctx.db.session.count()).toBe(sessionCount);
    const headers = { authorization: `Bearer ${login.json().accessToken}` };
    expect((await ctx.app.inject({ method: 'GET', url: '/admin/session', headers })).json())
      .toEqual({ username: ctx.env.ADMIN_USERNAME });
    expect((await ctx.app.inject({ method: 'GET', url: '/me', headers })).statusCode).toBe(401);
    expect((await ctx.app.inject({ method: 'POST', url, headers, payload: { reason: '' } })).statusCode).toBe(400);
    const res = await ctx.app.inject({ method: 'POST', url, headers, payload });
    expect(res.statusCode).toBe(200);
    expect(res.json().phone).toBe('0822222222');
    const logs = await ctx.db.auditLog.findMany({ where: { action: 'admin.view_phone', targetId: target.me.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      actorId: null, targetId: target.me.id, reason: payload.reason,
      after: { adminUsername: ctx.env.ADMIN_USERNAME },
    });
  });

  it('suspends a buyer after 2 unpaid orders', async () => {
    const { seller, item } = await sellerWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    for (let i = 0; i < 2; i++) {
      const o = (await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, lines: [{ itemId: item.id, qty: 1, optionIds: [opt(item, 'ไม่เผ็ด')] }] }] })).json().orders[0];
      await seller.call('POST', `/orders/${o.id}/accept`, { prepMinutes: 10 });
      await seller.upload(`/orders/${o.id}/drop`, { slot: '1' });
      await ctx.db.order.update({ where: { id: o.id }, data: { payRequestedAt: new Date(Date.now() - 3 * 3600_000) } });
      expect((await seller.call('POST', `/orders/${o.id}/cancel-unpaid`)).statusCode).toBe(200);
    }
    const u = await ctx.db.user.findUniqueOrThrow({ where: { id: buyer.me.id } });
    expect(u).toMatchObject({ status: 'suspended', unpaidStrikes: 2 });
  });

  it('gives one strike, not two, when the seller double-taps cancel-unpaid', async () => {
    const { seller, item } = await sellerWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    const o = (await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, lines: [{ itemId: item.id, qty: 1, optionIds: [opt(item, 'ไม่เผ็ด')] }] }] })).json().orders[0];
    await seller.call('POST', `/orders/${o.id}/accept`, { prepMinutes: 10 });
    await seller.upload(`/orders/${o.id}/drop`, { slot: '1' });
    await ctx.db.order.update({ where: { id: o.id }, data: { payRequestedAt: new Date(Date.now() - 3 * 3600_000) } });
    const taps = await Promise.all([1, 2].map(() => seller.call('POST', `/orders/${o.id}/cancel-unpaid`)));
    expect(taps.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const u = await ctx.db.user.findUniqueOrThrow({ where: { id: buyer.me.id } });
    expect(u).toMatchObject({ status: 'active', unpaidStrikes: 1 });
  });

  it('keeps no bag photo from a drop that was refused', async () => {
    const { seller, item } = await sellerWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    const order = () => buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, lines: [{ itemId: item.id, qty: 1, optionIds: [opt(item, 'ไม่เผ็ด')] }] }] }).then((r) => r.json().orders[0]);
    // Double tap: both requests pass the early check, the loser's photo must not stay behind.
    const o = await order();
    await seller.call('POST', `/orders/${o.id}/accept`, { prepMinutes: 10 });
    const before = ctx.storage.files.size;
    const taps = await Promise.all([1, 2].map(() => seller.upload(`/orders/${o.id}/drop`, { slot: '1' })));
    expect(taps.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(ctx.storage.files.size).toBe(before + 1);
    // Refused by the payment check: nothing is stored at all.
    const o2 = await order();
    await seller.call('POST', `/orders/${o2.id}/accept`, { prepMinutes: 10 });
    await ctx.db.shop.update({ where: { id: shopId }, data: { paymentMethod: 'external' } });
    expect((await seller.upload(`/orders/${o2.id}/drop`, { slot: '2' })).statusCode).toBe(400);
    expect(ctx.storage.files.size).toBe(before + 1);
  });

  it('stores a report about a food shop menu item for the admin', async () => {
    const { seller, item } = await sellerWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const res = await buyer.call('POST', '/reports', { shopItemId: item.id, reason: 'other', detail: 'รูปไม่ตรงปก' });
    expect(res.statusCode).toBe(201);
    expect(await ctx.db.report.findUniqueOrThrow({ where: { id: res.json().id } })).toMatchObject({ menuItemId: item.id });
    expect((await buyer.call('POST', '/reports', { shopItemId: '00000000-0000-4000-8000-00000000abcd', reason: 'other' })).statusCode).toBe(404);
    const admin = await ctx.app.inject({ method: 'POST', url: '/auth/admin/login', headers: { origin: ctx.env.WEB_ORIGIN.split(',')[0] }, payload: { username: ctx.env.ADMIN_USERNAME, password: ctx.env.ADMIN_PASSWORD } });
    const list = await ctx.app.inject({ method: 'GET', url: '/admin/reports', headers: { authorization: `Bearer ${admin.json().accessToken}` } });
    expect(list.json()[0]).toMatchObject({ menuItem: { id: item.id, name: item.name, shopName: 'ครัวป้าแดง' }, target: { id: seller.me.id } });
  });

  it('cannot drop an order twice', async () => {
    const { seller, item } = await sellerWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    const o = (await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, lines: [{ itemId: item.id, qty: 1, optionIds: [opt(item, 'ไม่เผ็ด')] }] }] })).json().orders[0];
    await seller.call('POST', `/orders/${o.id}/accept`, { prepMinutes: 10 });
    const taps = await Promise.all([1, 2].map(() => seller.upload(`/orders/${o.id}/drop`, { slot: '1' })));
    expect(taps.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  });

  it('second-hand listing: can publish without payment setup; ordering decrements stock and marks sold', async () => {
    const seller = await resident(ctx.app, '0811111111', 'เจ');
    const body = { kind: 'used', title: 'โต๊ะพับ', category: 'ของใช้', priceSatang: 30000, qty: 1, photoUrls: ['/files/public/a.jpg'], pickup: ['A'] };
    const created = await seller.call('POST', '/my/listings', body);
    expect(created.statusCode).toBe(201);
    const listing = created.json();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const order = (await buyer.call('POST', `/listings/${listing.id}/order`, { qty: 1, zone: 'A' })).json();
    await seller.call('POST', `/orders/${order.id}/accept`, { prepMinutes: 10 });
    expect((await seller.call('GET', `/listings/${listing.id}`)).json()).toMatchObject({ qty: 0, status: 'sold' });
    const dropped = (await seller.upload(`/orders/${order.id}/drop`, { slot: 'ล็อบบี้' })).json();
    expect(dropped.payment.amountSatang).toBe(30000);
  });

  it('finds a listing by the first 8 characters of its id for short share links', async () => {
    const seller = await resident(ctx.app, '0811111111', 'ป้าแดง', 'B-1201');
    const listing = (await seller.call('POST', '/my/listings', { kind: 'used', title: 'โต๊ะพับ', category: 'ของใช้', condition: 'good', priceSatang: 30000, qty: 1, photoUrls: ['/files/public/a.jpg'], pickup: ['A'] })).json();
    const guest = (url: string) => ctx.app.inject({ method: 'GET', url });
    const res = await guest(`/listings/by-code/${listing.id.slice(0, 8)}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: listing.id });
    const other = listing.id.startsWith('0') ? '1' : '0';
    expect((await guest(`/listings/by-code/${other}${listing.id.slice(1, 8)}`)).statusCode).toBe(404);
    expect((await guest('/listings/by-code/xyz')).statusCode).toBe(400);
  });

  it('publishes multiple market listings as separate records in one batch', async () => {
    const seller = await resident(ctx.app, '0811111111', 'เจ');
    await seller.call('PUT', '/me/promptpay', { promptpayId: '0811111111' });
    const future = new Date(Date.now() + 48 * 3600_000);
    const rows = [
      { kind: 'used', title: 'เก้าอี้ไม้', category: 'เฟอร์นิเจอร์', condition: 'good', priceSatang: 15000, qty: 1, photoUrls: ['/files/public/chair.jpg'], pickup: ['A'] },
      { kind: 'used', title: 'โต๊ะพับ', category: 'เฟอร์นิเจอร์', condition: 'fair', priceSatang: 25000, qty: 1, photoUrls: ['/files/public/table.jpg'], pickup: ['B'] },
      { kind: 'preorder', title: 'กล่องจัดระเบียบ', category: 'ของใช้ในบ้าน', priceSatang: 9900, qty: 5, photoUrls: ['/files/public/box.jpg'], pickup: ['A', 'door'], closeAt: future.toISOString() },
    ];
    const res = await seller.call('POST', '/my/listings/batch', { listings: rows });
    expect(res.statusCode).toBe(201);
    const { listings } = res.json();
    expect(listings).toHaveLength(3);
    expect(new Set(listings.map((l: { id: string }) => l.id)).size).toBe(3);
    expect(listings.map((l: { title: string; condition: string | null }) => [l.title, l.condition])).toEqual([
      ['เก้าอี้ไม้', 'good'],
      ['โต๊ะพับ', 'fair'],
      ['กล่องจัดระเบียบ', null],
    ]);
    expect((await seller.call('GET', '/my/listings')).json()).toHaveLength(3);
  });

  it('does not create any listings when one batch item is invalid', async () => {
    const seller = await resident(ctx.app, '0811111111', 'เจ');
    await seller.call('PUT', '/me/promptpay', { promptpayId: '0811111111' });
    const rows = [
      { kind: 'used', title: 'เก้าอี้ไม้', category: 'เฟอร์นิเจอร์', condition: 'good', priceSatang: 15000, qty: 1, photoUrls: ['/files/public/chair.jpg'], pickup: ['A'] },
      { kind: 'used', title: 'โต๊ะพับ', category: 'เฟอร์นิเจอร์', priceSatang: 25000, qty: 1, photoUrls: ['/files/public/table.jpg'], pickup: ['B'] },
    ];
    expect((await seller.call('POST', '/my/listings/batch', { listings: rows })).statusCode).toBe(400);
    expect((await seller.call('GET', '/my/listings')).json()).toHaveLength(0);
  });

  it('edits one active listing independently and locks edits while it has an open order', async () => {
    const seller = await resident(ctx.app, '0811111111', 'เจ');
    await seller.call('PUT', '/me/promptpay', { promptpayId: '0811111111' });
    const body = { kind: 'used', title: 'เก้าอี้เดิม', category: 'เฟอร์นิเจอร์', condition: 'good', priceSatang: 15000, qty: 2, photoUrls: ['/files/public/chair.jpg'], pickup: ['A'] };
    const listing = (await seller.call('POST', '/my/listings', body)).json();
    const edited = await seller.call('PUT', `/my/listings/${listing.id}`, { ...body, title: 'เก้าอี้ทำงาน', condition: 'like_new', priceSatang: 18000 });
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({ title: 'เก้าอี้ทำงาน', condition: 'like_new', priceSatang: 18000 });

    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    await buyer.call('POST', `/listings/${listing.id}/order`, { qty: 1, zone: 'A' });
    const locked = await seller.call('PUT', `/my/listings/${listing.id}`, { ...body, title: 'แก้ระหว่างมีออเดอร์' });
    expect(locked.statusCode).toBe(409);
    expect(locked.json().error.code).toBe('listing_has_orders');
  });
});

describe('keeping both sides informed', () => {
  const kinds = async (who: Awaited<ReturnType<typeof resident>>) =>
    ((await who.call('GET', '/notifications')).json() as { kind: string }[]).map((n) => n.kind);

  it('tells the buyer to pay when the item arrives, and the seller when a slip comes in', async () => {
    const seller = await resident(ctx.app, '0811111111', 'เจ');
    const listing = (await seller.call('POST', '/my/listings', { kind: 'used', title: 'โต๊ะพับ', category: 'ของใช้', condition: 'good', priceSatang: 30000, qty: 1, photoUrls: ['/files/public/a.jpg'], pickup: ['A'] })).json();
    const buyer = await resident(ctx.app, '0822222222', 'ซันนี่');
    const order = (await buyer.call('POST', `/listings/${listing.id}/order`, { qty: 1, zone: 'A' })).json();
    await seller.call('POST', `/orders/${order.id}/accept`, { prepMinutes: 10 });
    expect((await seller.upload(`/orders/${order.id}/drop`, { slot: '12', method: 'promptpay', promptpayId: '0811111111' })).statusCode).toBe(200);
    expect(await kinds(buyer)).toContain('order_pay_requested');

    expect((await buyer.upload(`/orders/${order.id}/slip`)).statusCode).toBe(200);
    expect(await kinds(seller)).toContain('payment_slip');

    await seller.call('POST', `/orders/${order.id}/payment-not-received`);
    expect(await kinds(buyer)).toContain('payment_not_received');

    await buyer.upload(`/orders/${order.id}/slip`);
    expect((await seller.call('POST', `/orders/${order.id}/confirm-payment`)).json().status).toBe('completed');
    expect(await kinds(buyer)).toContain('payment_confirmed');
  });

  it('keeps market sales out of the food shop dashboard', async () => {
    const { seller, item } = await sellerWithMenu();
    const shopId = (await seller.call('GET', '/my/shop')).json().id;
    const listing = (await seller.call('POST', '/my/listings', { kind: 'used', title: 'โต๊ะพับ', category: 'ของใช้', condition: 'good', priceSatang: 30000, qty: 1, photoUrls: ['/files/public/a.jpg'], pickup: ['A'] })).json();
    const buyer = await resident(ctx.app, '0822222222', 'มะลิ', 'A-0501');
    await buyer.call('POST', `/listings/${listing.id}/order`, { qty: 1, zone: 'A' });
    const checkout = await buyer.call('POST', '/checkout', { zone: 'A', shops: [{ shopId, roundId: null, note: null, lines: [{ itemId: item.id, qty: 1, optionIds: [opt(item, 'ไม่เผ็ด')], note: null }] }] });
    expect(checkout.statusCode).toBe(201);

    expect((await seller.call('GET', '/orders/seller-counts')).json().new).toBe(2);
    expect((await seller.call('GET', '/orders/seller-counts?kind=food')).json().new).toBe(1);
    expect((await seller.call('GET', '/orders/seller-counts?kind=market')).json().new).toBe(1);
    expect((await seller.call('GET', '/my/sales?range=today&kind=food')).json().totals.orders).toBe(1);
    expect((await seller.call('GET', '/my/sales?range=today')).json().totals.orders).toBe(2);
  });
});
