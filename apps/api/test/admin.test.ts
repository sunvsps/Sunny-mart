import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pushesSettled } from '../src/lib/notifications.js';
import { hashPassword } from '../src/lib/password.js';
import { newTotpSecret, totpCode } from '../src/lib/totp.js';
import { resident, setupApp } from './helpers.js';

const SECOND_PASSWORD = 'second-admin-password';
const TOTP = newTotpSecret();
let accounts = '';

let ctx: Awaited<ReturnType<typeof setupApp>>;
beforeAll(async () => {
  accounts = `nok:${await hashPassword(SECOND_PASSWORD)}:${TOTP}`;
});
beforeEach(async () => {
  if (ctx) {
    await ctx.app.close();
    await ctx.db.$disconnect();
  }
  process.env.ADMIN_ACCOUNTS = accounts;
  ctx = await setupApp();
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.db.$disconnect();
  delete process.env.ADMIN_ACCOUNTS;
});

const browser = { origin: 'http://localhost:5173' };
async function adminLogin() {
  const res = await ctx.app.inject({ method: 'POST', url: '/auth/admin/login', headers: browser, payload: { username: ctx.env.ADMIN_USERNAME, password: ctx.env.ADMIN_PASSWORD } });
  expect(res.statusCode).toBe(200);
  const headers = { authorization: `Bearer ${res.json().accessToken}` };
  return (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) => ctx.app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
}
const why = { reason: 'ตรวจสอบตามเรื่องร้องเรียน' };

const shopBody = { name: 'ครัวป้าแดง', category: 'อาหาร', paymentMethod: 'promptpay', promptpayId: '0812345678', promptpayName: 'ป้าแดง', zones: ['A', 'B'], hours: null, photoUrl: '/files/public/shop.jpg' };
const menu = { name: 'ข้าวผัด', priceSatang: 5000, photoUrl: '/files/public/x.jpg', section: 'จานเดียว', optionGroups: [] };
async function shopWithMenu() {
  const seller = await resident(ctx.app, '0811111111', 'ป้าแดง', 'B-1201');
  expect((await seller.call('POST', '/my/shop', shopBody)).statusCode).toBe(201);
  const item = (await seller.call('POST', '/my/shop/menu', menu)).json();
  const shopId = (await seller.call('GET', '/my/shop')).json().id as string;
  return { seller, item, shopId };
}
const order = (shopId: string, itemId: string) => ({ zone: 'A', shops: [{ shopId, lines: [{ itemId, qty: 1, optionIds: [] }] }] });

describe('admin logins', () => {
  it('gives each extra admin their own login with a 6-digit code, and logs every sign-in', async () => {
    const login = (payload: object) => ctx.app.inject({ method: 'POST', url: '/auth/admin/login', headers: browser, payload });
    expect((await login({ username: 'nok', password: 'wrong-password-123' })).statusCode).toBe(401);
    const noCode = await login({ username: 'nok', password: SECOND_PASSWORD });
    expect(noCode.statusCode).toBe(401);
    expect(noCode.json().error.code).toBe('totp_required');
    const badCode = await login({ username: 'nok', password: SECOND_PASSWORD, code: totpCode(TOTP) === '000000' ? '111111' : '000000' });
    expect(badCode.json().error.code).toBe('totp_invalid');
    const ok = await login({ username: 'nok', password: SECOND_PASSWORD, code: totpCode(TOTP) });
    expect(ok.statusCode).toBe(200);
    const headers = { authorization: `Bearer ${ok.json().accessToken}` };
    expect((await ctx.app.inject({ method: 'GET', url: '/admin/session', headers })).json()).toEqual({ username: 'nok' });
    const refreshed = await ctx.app.inject({ method: 'POST', url: '/admin/session/refresh', headers });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json().accessToken).toBeTruthy();
    const logins = await ctx.db.auditLog.findMany({ where: { action: 'admin.login' } });
    expect(logins.map((l) => (l.after as { adminUsername: string }).adminUsername)).toEqual(['nok']);
  });

  it('refuses a token whose login was removed from the environment', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: '/auth/admin/login', headers: browser, payload: { username: 'nok', password: SECOND_PASSWORD, code: totpCode(TOTP) } });
    const headers = { authorization: `Bearer ${res.json().accessToken}` };
    await ctx.app.close();
    await ctx.db.$disconnect();
    process.env.ADMIN_ACCOUNTS = '';
    ctx = await setupApp();
    expect((await ctx.app.inject({ method: 'GET', url: '/admin/session', headers })).statusCode).toBe(401);
  });
});

describe('shops, menus and reviews', () => {
  it('suspends a shop so buyers cannot see or order from it and the owner cannot reopen it', async () => {
    const admin = await adminLogin();
    const { seller, item, shopId } = await shopWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'มะลิ');
    expect((await admin('POST', `/admin/shops/${shopId}/suspend`, { reason: 'x' })).statusCode).toBe(400);
    expect((await admin('POST', `/admin/shops/${shopId}/suspend`, why)).statusCode).toBe(200);
    expect((await buyer.call('GET', '/shops')).json()).toHaveLength(0);
    expect((await buyer.call('GET', `/shops/${shopId}`)).statusCode).toBe(404);
    expect((await buyer.call('POST', '/checkout', order(shopId, item.id))).json().error.code).toBe('shop_unavailable');
    expect((await seller.call('POST', '/my/shop/status', { status: 'open' })).json().error.code).toBe('shop_suspended');
    expect((await seller.call('GET', '/my/shop')).json().suspended).toMatchObject({ reason: why.reason });
    expect((await admin('GET', '/admin/shops?status=suspended')).json().total).toBe(1);

    expect((await admin('POST', `/admin/shops/${shopId}/unsuspend`, why)).statusCode).toBe(200);
    expect((await seller.call('POST', '/my/shop/status', { status: 'open' })).statusCode).toBe(200);
    expect((await buyer.call('GET', '/shops')).json()).toHaveLength(1);
    const actions = (await ctx.db.auditLog.findMany({ where: { targetId: shopId, action: { startsWith: 'admin.' } }, orderBy: { at: 'asc' } })).map((a) => a.action);
    expect(actions).toEqual(['admin.shop_suspend', 'admin.shop_unsuspend']);
  });

  it('hides and restores a menu item, and shows the full shop to the admin', async () => {
    const admin = await adminLogin();
    const { item, shopId } = await shopWithMenu();
    expect((await admin('POST', `/admin/menu/${item.id}/hide`, why)).statusCode).toBe(200);
    expect((await ctx.app.inject({ method: 'GET', url: `/shops/${shopId}` })).json().menu).toHaveLength(0);
    const detail = (await admin('GET', `/admin/shops/${shopId}`)).json();
    expect(detail.menu).toHaveLength(1);
    expect(detail.menu[0].archivedAt).toBeTruthy();
    expect((await admin('POST', `/admin/menu/${item.id}/restore`, why)).statusCode).toBe(200);
    expect((await ctx.app.inject({ method: 'GET', url: `/shops/${shopId}` })).json().menu).toHaveLength(1);
  });

  it('hides a review from the shop page and its rating', async () => {
    const admin = await adminLogin();
    const { item, shopId } = await shopWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'มะลิ');
    const o = (await buyer.call('POST', '/checkout', order(shopId, item.id))).json().orders[0];
    await ctx.db.order.update({ where: { id: o.id }, data: { status: 'completed', completedAt: new Date() } });
    expect((await buyer.call('POST', `/orders/${o.id}/review`, { rating: 1, text: 'แย่มาก' })).statusCode).toBe(201);
    const review = (await admin('GET', '/admin/reviews')).json().items[0];
    expect(review).toMatchObject({ rating: 1, text: 'แย่มาก', hiddenAt: null });
    expect((await admin('POST', `/admin/reviews/${review.id}/hide`, why)).statusCode).toBe(200);
    const shop = (await ctx.app.inject({ method: 'GET', url: `/shops/${shopId}` })).json();
    expect(shop.reviews).toHaveLength(0);
    expect(shop.rating).toBeNull();
    expect((await admin('GET', '/admin/reviews?state=hidden')).json().total).toBe(1);
    expect((await admin('POST', `/admin/reviews/${review.id}/unhide`, why)).statusCode).toBe(200);
    expect((await ctx.app.inject({ method: 'GET', url: `/shops/${shopId}` })).json().reviews).toHaveLength(1);
  });
});

describe('orders', () => {
  it('lets an admin cancel a stuck order and tells both sides', async () => {
    const admin = await adminLogin();
    const { seller, item, shopId } = await shopWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'มะลิ');
    const o = (await buyer.call('POST', '/checkout', order(shopId, item.id))).json().orders[0];
    expect((await admin('GET', `/admin/orders/${o.id}`)).json()).toMatchObject({ canCancel: true, canConfirmPayment: false, seller: { id: seller.me.id } });
    expect((await admin('POST', `/admin/orders/${o.id}/cancel`, why)).statusCode).toBe(200);
    expect((await buyer.call('GET', `/orders/${o.id}`)).json()).toMatchObject({ status: 'cancelled' });
    expect((await admin('POST', `/admin/orders/${o.id}/cancel`, why)).statusCode).toBe(409);
    await pushesSettled();
    const kinds = await ctx.db.notification.findMany({ where: { kind: 'order_cancelled', title: 'แอดมินยกเลิกออเดอร์' } });
    expect(kinds.map((n) => n.userId).sort()).toEqual([buyer.me.id, seller.me.id].sort());
  });

  it('settles a "money not received" dispute once the admin checked the slip', async () => {
    const admin = await adminLogin();
    const { seller, item, shopId } = await shopWithMenu();
    const buyer = await resident(ctx.app, '0822222222', 'มะลิ');
    const o = (await buyer.call('POST', '/checkout', order(shopId, item.id))).json().orders[0];
    await seller.call('POST', `/orders/${o.id}/accept`, { prepMinutes: 10 });
    await seller.upload(`/orders/${o.id}/drop`, { slot: '3' });
    await buyer.upload(`/orders/${o.id}/slip`);
    await seller.call('POST', `/orders/${o.id}/payment-not-received`);
    const health = (await admin('GET', '/admin/health')).json();
    expect(health.disputed).toBe(1);
    expect((await admin('GET', '/admin/orders?queue=disputed')).json().total).toBe(1);
    expect((await admin('GET', `/admin/orders/${o.id}`)).json()).toMatchObject({ canConfirmPayment: true, payment: { status: 'not_received', hasSlip: true } });
    expect((await admin('POST', `/admin/orders/${o.id}/confirm-payment`, why)).statusCode).toBe(200);
    expect((await buyer.call('GET', `/orders/${o.id}`)).json()).toMatchObject({ status: 'completed', payment: { status: 'confirmed' } });
  });
});

describe('board, listings and services', () => {
  it('hides a comment and a post, and restores only what an admin hid', async () => {
    const admin = await adminLogin();
    const author = await resident(ctx.app, '0811111111', 'เจ');
    const other = await resident(ctx.app, '0822222222', 'มะลิ');
    const post = (await author.call('POST', '/posts', { tag: 'q', title: 'ถามเรื่องที่จอดรถ' })).json();
    const comment = (await other.call('POST', `/posts/${post.id}/comments`, { body: 'ข้อความไม่สุภาพ' })).json();
    expect((await admin('POST', `/admin/comments/${comment.id}/hide`, why)).statusCode).toBe(200);
    const seen = (await other.call('GET', `/posts/${post.id}`)).json();
    // Like a reply its author removed: it keeps its place, with nothing in it.
    expect(seen.commentList[0]).toMatchObject({ deleted: true, body: '' });
    expect(seen.comments).toBe(0);
    expect((await admin('GET', `/admin/posts/${post.id}`)).json().comments[0].hiddenAt).toBeTruthy();

    expect((await admin('POST', `/admin/posts/${post.id}/hide`, why)).statusCode).toBe(200);
    expect((await other.call('GET', '/posts')).json()).toHaveLength(0);
    expect((await admin('GET', '/admin/posts?state=hidden')).json().items[0]).toMatchObject({ id: post.id, hiddenByAdmin: true });
    expect((await admin('POST', `/admin/posts/${post.id}/restore`, why)).statusCode).toBe(200);
    expect((await other.call('GET', '/posts')).json()).toHaveLength(1);

    const own = (await author.call('POST', '/posts', { tag: 'q', title: 'ลบเอง' })).json();
    await author.call('DELETE', `/posts/${own.id}`);
    expect((await admin('POST', `/admin/posts/${own.id}/restore`, why)).json().error.code).toBe('deleted_by_author');
  });

  it('puts a hidden listing back in its previous state', async () => {
    const admin = await adminLogin();
    const seller = await resident(ctx.app, '0811111111', 'เจ');
    const listing = (await seller.call('POST', '/my/listings', { kind: 'used', title: 'โต๊ะพับ', category: 'ของใช้', condition: 'good', priceSatang: 30000, qty: 1, photoUrls: ['/files/public/a.jpg'], pickup: ['A'] })).json();
    expect((await admin('POST', `/admin/listings/${listing.id}/hide`, why)).statusCode).toBe(200);
    expect((await admin('GET', '/admin/listings?status=hidden')).json().total).toBe(1);
    const res = await admin('POST', `/admin/listings/${listing.id}/unhide`, why);
    expect(res.json()).toMatchObject({ ok: true, status: 'active' });
  });

  it('lists services and cancels a booking for both sides', async () => {
    const admin = await adminLogin();
    const provider = await resident(ctx.app, '0811111111', 'ครูสอนว่ายน้ำ');
    const buyer = await resident(ctx.app, '0822222222', 'มะลิ');
    const p = (await provider.call('PUT', '/my/service', { name: 'Swim', category: 'swim', photoUrl: '/files/public/a.jpg', packages: [{ name: 'Private', minutes: 60, priceSatang: 50000 }] })).json();
    const booking = (await buyer.call('POST', '/bookings', { packageId: p.packages[0].id, startAt: new Date(Date.now() + 86400000).toISOString() })).json();
    expect((await admin('GET', '/admin/services')).json()[0]).toMatchObject({ name: 'Swim', openBookings: 1 });
    expect((await admin('POST', `/admin/bookings/${booking.id}/cancel`, why)).statusCode).toBe(200);
    expect((await admin('GET', '/admin/bookings?status=cancelled')).json().total).toBe(1);
    expect((await admin('POST', `/admin/bookings/${booking.id}/cancel`, why)).statusCode).toBe(409);
  });
});

describe('members and announcements', () => {
  it('pages members, shows one member in full, and manages who gets admin alerts', async () => {
    const admin = await adminLogin();
    const a = await resident(ctx.app, '0811111111', 'เจ', 'A-0101');
    await resident(ctx.app, '0822222222', 'มะลิ', 'A-0202');
    const list = (await admin('GET', '/admin/users?q=0202')).json();
    expect(list).toMatchObject({ total: 1, items: [{ nickname: 'มะลิ' }] });
    expect((await admin('POST', `/admin/users/${a.me.id}/status`, { status: 'suspended', ...why })).statusCode).toBe(200);
    const detail = (await admin('GET', `/admin/users/${a.me.id}`)).json();
    expect(detail).toMatchObject({ nickname: 'เจ', status: 'suspended' });
    expect(detail.history[0]).toMatchObject({ action: 'admin.user_suspend', reason: why.reason, admin: ctx.env.ADMIN_USERNAME });
    expect((await admin('POST', `/admin/users/${a.me.id}/role`, { role: 'admin', ...why })).json().error.code).toBe('inactive');
    await admin('POST', `/admin/users/${a.me.id}/status`, { status: 'active', ...why });
    expect((await admin('POST', `/admin/users/${a.me.id}/role`, { role: 'admin', ...why })).statusCode).toBe(200);
    // Alerts only: a resident marked admin still cannot use the admin API with their own login.
    expect((await a.call('GET', '/admin/health')).statusCode).toBe(401);
  });

  it('sends an announcement to every active resident of a building', async () => {
    const admin = await adminLogin();
    await resident(ctx.app, '0811111111', 'เจ');
    const b = await resident(ctx.app, '0822222222', 'มะลิ');
    await ctx.db.user.update({ where: { id: b.me.id }, data: { building: 'B' } });
    const res = await admin('POST', '/admin/broadcast', { title: 'ปิดน้ำพรุ่งนี้', body: 'ปิดน้ำ 9:00-12:00 เพื่อล้างถัง', audience: 'B' });
    expect(res.json()).toEqual({ sent: 1 });
    expect((await b.call('GET', '/notifications')).json()[0]).toMatchObject({ kind: 'announcement', title: 'ปิดน้ำพรุ่งนี้' });
    expect((await admin('GET', '/admin/broadcasts')).json()[0]).toMatchObject({ title: 'ปิดน้ำพรุ่งนี้', sent: 1, audience: 'B' });
  });
});
