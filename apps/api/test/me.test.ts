import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { runJobs } from '../src/jobs.js';
import { DisabledEmail, DisabledSms, type SmsSender } from '../src/lib/sms.js';
import { maskTarget, otpService } from '../src/lib/otp.js';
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

  it('keeps phone-change codes apart from phone-login codes', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    const req = await u.call('POST', '/me/phone/request', { phone: '0822223333' });
    expect(req.statusCode).toBe(200);
    // A login code can be asked for straight away (no shared resend wait) ...
    const login = await ctx.app.inject({ method: 'POST', url: '/auth/otp/request', payload: { phone: '0822223333' } });
    expect(login.statusCode).toBe(200);
    // ... and the phone-change code does not log anyone in.
    if (login.json().devCode !== req.json().devCode) {
      const wrongFlow = await ctx.app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: '0822223333', code: req.json().devCode } });
      expect(wrongFlow.json().error.code).toBe('otp_wrong');
    }
    const ok = await u.call('POST', '/me/phone/verify', { phone: '0822223333', code: req.json().devCode });
    expect(ok.statusCode).toBe(200);
  });

  it('refuses a phone that another resident already uses', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    await resident(ctx.app, '0822223333', 'ต้น');
    const res = await u.call('POST', '/me/phone/request', { phone: '0822223333' });
    expect(res.statusCode).toBe(409);
  });

  it('says so when the new number is already the current one', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    const res = await u.call('POST', '/me/phone/request', { phone: '081-111-1111' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({ code: 'same_phone', message: 'นี่คือเบอร์ปัจจุบันของคุณอยู่แล้ว' });
  });

  it('says so when the new email is already the current one, or taken by someone else', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    const first = await u.call('POST', '/me/email/request', { email: 'sunny@example.com' });
    await u.call('POST', '/me/email/verify', { email: 'sunny@example.com', code: first.json().devCode });
    const same = await u.call('POST', '/me/email/request', { email: 'Sunny@Example.com' });
    expect(same.statusCode).toBe(409);
    expect(same.json().error).toMatchObject({ code: 'same_email', message: 'นี่คืออีเมลปัจจุบันของคุณอยู่แล้ว' });

    const other = await resident(ctx.app, '0822223333', 'ต้น');
    const taken = await other.call('POST', '/me/email/request', { email: 'sunny@example.com' });
    expect(taken.statusCode).toBe(409);
    expect(taken.json().error).toMatchObject({ code: 'email_taken', message: 'อีเมลนี้ใช้กับบัญชีอื่นแล้ว' });
  });

  it('tells the user when the SMS could not be sent, without using up the resend wait', async () => {
    let fail = false;
    const flaky: SmsSender = {
      exposesCode: true,
      enabled: true,
      async sendOtp() {
        if (fail) throw new Error('gateway down');
      },
    };
    await ctx.app.close();
    await ctx.db.$disconnect();
    ctx = await setupApp({ sms: flaky });
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    fail = true;
    const res = await u.call('POST', '/me/phone/request', { phone: '0822223333' });
    expect(res.statusCode).toBe(502);
    expect(res.json().error).toMatchObject({ code: 'sms_send_failed', message: 'ส่ง SMS ไม่สำเร็จ ตรวจเบอร์แล้วลองใหม่อีกครั้ง' });
    expect(res.json().devCode).toBeUndefined();
    // The failed code was discarded, so trying again right away is allowed.
    fail = false;
    expect((await u.call('POST', '/me/phone/request', { phone: '0822223333' })).statusCode).toBe(200);
  });

  it('logs whether each code was sent, failed or was rate limited, with the target masked', async () => {
    const lines: { level: string; obj: { otp: Record<string, unknown> }; msg: string }[] = [];
    const log = {
      info: (obj: object, msg: string) => lines.push({ level: 'info', obj: obj as never, msg }),
      warn: (obj: object, msg: string) => lines.push({ level: 'warn', obj: obj as never, msg }),
    };
    const otp = otpService(ctx.db, ctx.env.PHONE_HASH_KEY);
    const send = (key: string, deliver: () => Promise<void>) => otp.send(key, { channel: 'sms', purpose: 'change_phone', target: '+66812345678', deliver, log });

    await send('k1', async () => undefined);
    await expect(send('k2', async () => { throw new Error('THSMS delivery failed (HTTP 401)'); })).rejects.toMatchObject({ statusCode: 502 });
    await expect(send('k1', async () => undefined)).rejects.toMatchObject({ statusCode: 429 });

    expect(lines.map((l) => [l.level, l.obj.otp.result])).toEqual([['info', 'sent'], ['warn', 'failed'], ['info', 'limited']]);
    expect(lines[0]!.obj.otp).toMatchObject({ channel: 'sms', purpose: 'change_phone', to: 'xxx-xxx-5678' });
    expect(lines[1]).toMatchObject({ msg: 'OTP sms send FAILED', obj: { otp: { error: 'THSMS delivery failed (HTTP 401)' } } });
    expect(JSON.stringify(lines)).not.toContain('812345678');
    expect(maskTarget('sunny@example.com')).toBe('s***@example.com');
  });

  it('says SMS and email are not turned on instead of failing, and tells the app', async () => {
    const working = await resident(ctx.app, '0811111111', 'ซันนี่');
    expect(working.me.otpChannels).toEqual({ sms: true, email: true });
    await ctx.app.close();
    await ctx.db.$disconnect();
    ctx = await setupApp({ sms: new DisabledSms(), mail: new DisabledEmail() });
    const res = await ctx.app.inject({ method: 'POST', url: '/auth/email/request', payload: { email: 'a@example.com' } });
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toMatchObject({ code: 'email_unavailable' });
    expect(await ctx.db.otpChallenge.count()).toBe(0);
  });

  it('never shows a library message or a route path to the user, only plain Thai', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    const missing = await u.call('POST', '/me/delete', {});
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error.message).toBe('ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบแล้วลองใหม่');
    const lost = await u.call('GET', '/no-such-page');
    expect(lost.json()).toEqual({ error: { code: 'not_found', message: 'ไม่พบหน้าที่ต้องการ' } });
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

  it('keeps who they were for admins, and a re-signup with the same phone inherits unpaid strikes', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่', 'A-909');
    expect((await u.call('POST', '/me/delete', { confirm: 'ลบ' })).statusCode).toBe(204);
    const row = await ctx.db.user.findUniqueOrThrow({ where: { id: u.me.id } });
    expect(row).toMatchObject({ status: 'deleted', nickname: 'ผู้ใช้ที่ลบแล้ว', room: 'A-909' });
    expect(row.phoneEnc).toBeTruthy();
    const log = await ctx.db.auditLog.findFirstOrThrow({ where: { action: 'user.delete_profile', targetId: u.me.id } });
    expect(log.before).toMatchObject({ nickname: 'ซันนี่', room: 'A-909', building: 'A', phoneLast4: '1111' });

    // Strikes survive deleting and signing up again.
    await ctx.db.user.update({ where: { id: u.me.id }, data: { unpaidStrikes: 1 } });
    await ctx.db.otpChallenge.deleteMany();
    const again = await resident(ctx.app, '0811111111', 'ชื่อใหม่');
    expect(again.me.id).not.toBe(u.me.id);
    expect((await ctx.db.user.findUniqueOrThrow({ where: { id: again.me.id } })).unpaidStrikes).toBe(1);
    // ...and block the next deletion until an admin clears them.
    expect((await again.call('POST', '/me/delete', { confirm: 'ลบ' })).json().error.code).toBe('unpaid_strikes');

    // Admin sees the deleted profile with its old name, searchable by that name.
    const login = await ctx.app.inject({ method: 'POST', url: '/auth/admin/login', headers: { origin: 'http://localhost:5173' }, payload: { username: ctx.env.ADMIN_USERNAME, password: ctx.env.ADMIN_PASSWORD } });
    const headers = { authorization: `Bearer ${login.json().accessToken}` };
    const list = (await ctx.app.inject({ method: 'GET', url: `/admin/users?status=deleted&q=${encodeURIComponent('ซันนี่')}`, headers })).json();
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ id: u.me.id, status: 'deleted', formerNickname: 'ซันนี่' });
    const detail = (await ctx.app.inject({ method: 'GET', url: `/admin/users/${u.me.id}`, headers })).json();
    expect(detail).toMatchObject({ status: 'deleted', deletedProfile: { nickname: 'ซันนี่', room: 'A-909' }, recentOrders: [], recentSales: [] });
    expect(detail.deletedAt).toBeTruthy();
  });

  it('waits 7 days after the last finished order before a profile can be deleted', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่');
    const seller = await resident(ctx.app, '0822223333', 'คนขาย');
    const listing = await ctx.db.listing.create({
      data: { condoId: seller.me.condoId, sellerId: seller.me.id, kind: 'used', title: 'พัดลม', category: 'ของใช้', priceSatang: 5000 },
    });
    const order = await ctx.db.order.create({
      data: { condoId: u.me.condoId, buyerId: u.me.id, listingId: listing.id, checkoutId: '00000000-0000-4000-8000-000000000001', status: 'completed', subtotalSatang: 5000, totalSatang: 5000, endedAt: new Date() },
    });
    expect((await u.call('POST', '/me/delete', { confirm: 'ลบ' })).json().error.code).toBe('recent_orders');
    expect((await seller.call('POST', '/me/delete', { confirm: 'ลบ' })).json().error.code).toBe('recent_orders');
    await ctx.db.order.update({ where: { id: order.id }, data: { endedAt: new Date(Date.now() - 8 * 86_400_000) } });
    expect((await u.call('POST', '/me/delete', { confirm: 'ลบ' })).statusCode).toBe(204);
  });

  it('purges what was kept from a deleted profile 1 year after deletion', async () => {
    const u = await resident(ctx.app, '0811111111', 'ซันนี่', 'A-909');
    expect((await u.call('POST', '/me/delete', { confirm: 'ลบ' })).statusCode).toBe(204);
    const jobs = { db: ctx.db, storage: ctx.storage, cipher: ctx.app.deps.cipher, log: ctx.app.log };
    await ctx.db.user.update({ where: { id: u.me.id }, data: { deletedAt: new Date(Date.now() - 300 * 86_400_000) } });
    expect((await runJobs(jobs)).deletedProfilesPurged).toBe(0);
    expect((await ctx.db.user.findUniqueOrThrow({ where: { id: u.me.id } })).phoneEnc).toBeTruthy();
    await ctx.db.user.update({ where: { id: u.me.id }, data: { deletedAt: new Date(Date.now() - 366 * 86_400_000) } });
    const summary = await runJobs(jobs);
    expect(summary.deletedProfilesPurged).toBe(1);
    const row = await ctx.db.user.findUniqueOrThrow({ where: { id: u.me.id } });
    expect(row).toMatchObject({ phoneEnc: null, phoneLast4: null, room: '', bankAccountEnc: null });
    expect(row.phoneHash).toMatch(/^deleted:[0-9a-f-]{36}$/);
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
