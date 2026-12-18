import { defaultCondoId } from '../src/env.js';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { hmac } from '../src/lib/crypto.js';
import { otpLogin, setupApp } from './helpers.js';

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

async function register(phone = '081-234-5678') {
  const verify = await otpLogin(ctx.app, phone);
  expect(verify.json().status).toBe('needs_profile');
  return ctx.app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { signupToken: verify.json().signupToken, nickname: 'ซันนี่', room: 'A-1205', building: 'A', pdpaConsent: true },
  });
}

it('maps the legacy condo setting to the migrated seed UUID', () => {
  expect(defaultCondoId.parse('life-sathorn-sierra')).toBe('00000000-0000-4000-8000-000000000001');
});

describe('phone OTP signup and login', () => {
  it('rejects a non-Thai-mobile number in Thai', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: '/auth/otp/request', payload: { phone: '021234567' } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toBe('เบอร์มือถือไม่ถูกต้อง');
  });

  it('registers a new resident immediately, with no admin approval', async () => {
    const res = await register();
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.me).toMatchObject({ nickname: 'ซันนี่', room: 'A-1205', building: 'A', status: 'active', role: 'member' });
    expect(body.me.phoneMasked).toBe('0xx-xxx-5678');

    const me = await ctx.app.inject({ method: 'GET', url: '/me', headers: { authorization: `Bearer ${body.accessToken}` } });
    expect(me.statusCode).toBe(200);
    expect(me.json().condoName).toBe('Test Condo');
  });

  it('stores the phone encrypted and hashed, never in plain text', async () => {
    await register('0812345678');
    const user = await ctx.db.user.findFirstOrThrow();
    expect(user.phoneEnc).not.toContain('812345678');
    expect(user.phoneHash).toBe(hmac(ctx.env.PHONE_HASH_KEY, '+66812345678'));
    expect(ctx.app.deps.cipher.decrypt(user.phoneEnc!)).toBe('+66812345678');
  });

  it('logs an existing resident straight in, whatever format the number is typed in', async () => {
    await register('0812345678');
    await ctx.db.otpChallenge.deleteMany(); // skip the 60s resend wait
    const res = await otpLogin(ctx.app, '+66 81 234 5678');
    expect(res.json().status).toBe('logged_in');
    expect(res.json().accessToken).toBeTruthy();
  });

  it('requires PDPA consent', async () => {
    const verify = await otpLogin(ctx.app, '0812345678');
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { signupToken: verify.json().signupToken, nickname: 'a', room: '1', building: 'B', pdpaConsent: false },
    });
    expect(res.statusCode).toBe(400);
  });

  it('rejects a wrong code and locks after 5 attempts', async () => {
    await ctx.app.inject({ method: 'POST', url: '/auth/otp/request', payload: { phone: '0812345678' } });
    for (let i = 0; i < 5; i++) {
      const r = await ctx.app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: '0812345678', code: '000000' } });
      expect(r.json().error.code).toBe('otp_wrong');
    }
    const locked = await ctx.app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: '0812345678', code: '000000' } });
    expect(locked.json().error.code).toBe('otp_locked');
  });

  it('does not let parallel wrong guesses get past the 5-attempt limit', async () => {
    const req = await ctx.app.inject({ method: 'POST', url: '/auth/otp/request', payload: { phone: '0812345678' } });
    const wrong = req.json().devCode === '000000' ? '111111' : '000000';
    const results = await Promise.all(Array.from({ length: 12 }, () =>
      ctx.app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: '0812345678', code: wrong } })));
    expect(results.filter((r) => r.json().error.code === 'otp_wrong')).toHaveLength(5);
    // Locked now: even the right code is refused until a new one is sent.
    const right = await ctx.app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: '0812345678', code: req.json().devCode } });
    expect(right.json().error.code).toBe('otp_locked');
  });

  it('makes a code single-use', async () => {
    const req = await ctx.app.inject({ method: 'POST', url: '/auth/otp/request', payload: { phone: '0812345678' } });
    const code = req.json().devCode;
    const first = await ctx.app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: '0812345678', code } });
    expect(first.statusCode).toBe(200);
    const again = await ctx.app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: '0812345678', code } });
    expect(again.statusCode).toBe(400);
  });

  it('enforces the 60 second resend wait', async () => {
    await ctx.app.inject({ method: 'POST', url: '/auth/otp/request', payload: { phone: '0812345678' } });
    const res = await ctx.app.inject({ method: 'POST', url: '/auth/otp/request', payload: { phone: '0812345678' } });
    expect(res.statusCode).toBe(429);
    expect(res.json().error.message).toMatch(/วินาที/);
  });

  it('rotates refresh tokens and rejects reuse', async () => {
    const registered = await register();
    const cookie = registered.headers['set-cookie'];
    expect(cookie).toContain('HttpOnly');
    expect(registered.json().refreshToken).toEqual(expect.any(String));
    expect(registered.json().me.id).toMatch(/^[a-f0-9-]{36}$/);
    const r1 = await ctx.app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: registered.json().refreshToken } });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().refreshToken).toEqual(expect.any(String));
    const reuse = await ctx.app.inject({ method: 'POST', url: '/auth/refresh', headers: { cookie: Array.isArray(cookie) ? cookie[0] : cookie } });
    expect(reuse.statusCode).toBe(401);
  });

  it('blocks suspended accounts', async () => {
    const { accessToken } = (await register()).json();
    await ctx.db.user.updateMany({ data: { status: 'suspended' } });
    const me = await ctx.app.inject({ method: 'GET', url: '/me', headers: { authorization: `Bearer ${accessToken}` } });
    expect(me.statusCode).toBe(403);
    expect(me.json().error.message).toMatch(/พัก/);
  });

  it('writes an audit entry on signup and keeps audit logs append-only', async () => {
    await register();
    const logs = await ctx.db.auditLog.findMany();
    expect(logs.map((l) => l.action)).toContain('user.register');
    expect(JSON.stringify(logs, (_k, v) => (typeof v === 'bigint' ? String(v) : v))).not.toContain('812345678');
    await expect(ctx.db.auditLog.updateMany({ data: { action: 'tampered' } })).rejects.toThrow();
    await expect(ctx.db.auditLog.deleteMany()).rejects.toThrow();
  });
});
