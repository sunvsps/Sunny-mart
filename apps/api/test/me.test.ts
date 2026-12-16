import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { otpLogin, resident, setupApp } from './helpers.js';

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

describe('หน้า "ฉัน"', () => {
  it('updates the display name and profile photo', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    const res = await u.call('PATCH', '/me', { nickname: 'ซันนี่ใหม่', avatarUrl: '/files/public/a.jpg' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ nickname: 'ซันนี่ใหม่', avatarUrl: '/files/public/a.jpg', email: null });
  });

  it('changes the phone only after the SMS code sent to the new number', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    const req = await u.call('POST', '/me/phone/request', { phone: '082-222-3333' });
    expect(req.statusCode).toBe(200);
    const wrong = await u.call('POST', '/me/phone/verify', { phone: '0822223333', code: '000000' === req.json().devCode ? '111111' : '000000' });
    expect(wrong.statusCode).toBe(400);
    const ok = await u.call('POST', '/me/phone/verify', { phone: '0822223333', code: req.json().devCode });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().phoneMasked).toBe('0xx-xxx-3333');
    // The new number now logs into the same account (skip the 60 s resend wait).
    await ctx.db.otpChallenge.deleteMany();
    const login = await otpLogin(ctx.app, '0822223333');
    expect(login.json()).toMatchObject({ status: 'logged_in', me: { id: u.me.id } });
  });

  it('refuses a phone that another resident already uses', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    await resident(ctx.app, '0822223333', 'ต้น');
    const res = await u.call('POST', '/me/phone/request', { phone: '0822223333' });
    expect(res.statusCode).toBe(409);
  });

  it('adds an email after the email code', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    const req = await u.call('POST', '/me/email/request', { email: 'Sunny@Example.com' });
    expect(req.statusCode).toBe(200);
    const ok = await u.call('POST', '/me/email/verify', { email: 'sunny@example.com', code: req.json().devCode });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().email).toBe('sunny@example.com');
  });

  it('deletes the profile only with the typed word, then signs out and frees the phone', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    expect((await u.call('POST', '/me/delete', { confirm: 'ok' })).statusCode).toBe(400);
    expect((await u.call('POST', '/me/delete', { confirm: 'ลบ' })).statusCode).toBe(204);
    expect((await u.call('GET', '/me')).statusCode).toBe(401);
    await ctx.db.otpChallenge.deleteMany();
    const again = await otpLogin(ctx.app, '0811111111');
    expect(again.json().status).toBe('needs_profile');
  });

  it('blocks profile deletion while a service booking is active', async () => {
    const seller = await resident(ctx.app, '0833333333', 'ผู้ให้บริการ');
    const buyer = await resident(ctx.app, '0844444444', 'ผู้จอง');
    const provider = (await seller.call('PUT', '/my/service', { name: 'ช่าง', category: 'ac', photoUrl: '/files/public/a.jpg', packages: [{ name: 'ล้าง', minutes: 60, priceSatang: 50000 }] })).json();
    const booking = await buyer.call('POST', '/bookings', { packageId: provider.packages[0].id, startAt: new Date(Date.now() + 86400000).toISOString() });
    expect(booking.statusCode).toBe(200);
    expect((await seller.call('POST', '/me/delete', { confirm: 'ลบ' })).json().error.code).toBe('open_bookings');
  });
});

describe('เปิดร้านอาหาร', () => {
  it('needs a shop photo as well as a name, and keeps several kinds', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    const body = { name: 'ครัวซันนี่', category: 'อาหาร · เครื่องดื่ม', paymentMethod: 'promptpay', promptpayId: '0811111111', promptpayName: 'ซันนี่', zones: ['A', 'door'], hours: null };
    const noPhoto = await u.call('POST', '/my/shop', body);
    expect(noPhoto.statusCode).toBe(400);
    expect(noPhoto.json().error.message).toBe('ใส่รูปร้านก่อนเปิดร้าน');
    const ok = await u.call('POST', '/my/shop', { ...body, photoUrl: '/files/public/s.jpg' });
    expect(ok.statusCode).toBe(201);
    expect(ok.json()).toMatchObject({ category: 'อาหาร · เครื่องดื่ม', zones: ['A', 'door'] });
  });
});
