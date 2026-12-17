import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupApp } from './helpers.js';

let ctx: Awaited<ReturnType<typeof setupApp>>;
beforeEach(async () => {
  if (ctx) { await ctx.app.close(); await ctx.db.$disconnect(); }
  ctx = await setupApp();
});
afterAll(async () => { if (ctx) { await ctx.app.close(); await ctx.db.$disconnect(); } });

describe('guest browsing and email login', () => {
  it('allows public browsing while keeping account data protected', async () => {
    for (const url of ['/shops', '/listings', '/posts', '/services']) {
      expect((await ctx.app.inject({ method: 'GET', url })).statusCode).toBe(200);
    }
    for (const url of ['/me', '/orders', '/my/listings', '/notifications']) {
      expect((await ctx.app.inject({ method: 'GET', url })).statusCode).toBe(401);
    }
    expect((await ctx.app.inject({ method: 'POST', url: '/checkout', payload: {} })).statusCode).toBe(401);
  });

  it('registers by email and signs back into the same account', async () => {
    const email = 'resident@example.com';
    const request = await ctx.app.inject({ method: 'POST', url: '/auth/email/request', payload: { email } });
    expect(request.statusCode).toBe(200);
    const { devCode } = request.json();
    const verify = await ctx.app.inject({ method: 'POST', url: '/auth/email/verify', payload: { email, code: devCode } });
    expect(verify.json().status).toBe('needs_profile');
    const registration = await ctx.app.inject({
      method: 'POST', url: '/auth/email/register',
      payload: { signupToken: verify.json().signupToken, nickname: 'Resident', room: 'A-101', building: 'A', pdpaConsent: true },
    });
    expect(registration.statusCode).toBe(201);
    const user = await ctx.db.user.findUniqueOrThrow({ where: { email } });
    expect(user.phoneHash).toBeNull();
    expect(user.emailVerifiedAt).toBeTruthy();
    expect((await ctx.app.inject({ method: 'POST', url: '/auth/email/verify', payload: { email, code: devCode } })).statusCode).toBe(400);
    await ctx.db.otpChallenge.deleteMany();
    const next = await ctx.app.inject({ method: 'POST', url: '/auth/email/request', payload: { email } });
    const login = await ctx.app.inject({ method: 'POST', url: '/auth/email/verify', payload: { email, code: next.json().devCode } });
    expect(login.json().status).toBe('logged_in');
    expect(login.json().me.id).toBe(user.id);
  });
  it('registers a password, logs in, and resets it using email OTP', async () => {
    const email = 'password@example.com';
    const password = 'Abc123!x';
    const request = await ctx.app.inject({ method: 'POST', url: '/auth/email/request', payload: { email } });
    const verified = await ctx.app.inject({ method: 'POST', url: '/auth/email/verify', payload: { email, code: request.json().devCode } });
    const registered = await ctx.app.inject({ method: 'POST', url: '/auth/email/register', payload: {
      signupToken: verified.json().signupToken, password, nickname: 'Resident', room: 'A-101', building: 'A', pdpaConsent: true,
    } });
    expect(registered.statusCode).toBe(201);
    const user = await ctx.db.user.findUniqueOrThrow({ where: { email } });
    expect(user.passwordHash).toMatch(/^scrypt-v1:/);
    expect(user.passwordHash).not.toContain(password);
    const login = (p: string) => ctx.app.inject({ method: 'POST', url: '/auth/password/login', payload: { email, password: p } });
    expect((await login('incorrect password')).statusCode).toBe(401);
    expect((await login(password)).json().me.id).toBe(user.id);
    const reset = await ctx.app.inject({ method: 'POST', url: '/auth/password/reset/request', payload: { email } });
    const tooShort = await ctx.app.inject({ method: 'POST', url: '/auth/password/reset/verify', payload: { email, code: reset.json().devCode, password: 'abcdefg123' } });
    expect(tooShort.statusCode).toBe(400);
    const changed = await ctx.app.inject({ method: 'POST', url: '/auth/password/reset/verify', payload: { email, code: reset.json().devCode, password: 'Xyz789#q' } });
    expect(changed.statusCode).toBe(200);
    expect((await login(password)).statusCode).toBe(401);
    expect((await login('Xyz789#q')).statusCode).toBe(200);
  });

  it('validates LINE state and creates a LINE account after token verification', async () => {
    ctx.env.LINE_CHANNEL_ID = '1234567890';
    ctx.env.LINE_CHANNEL_SECRET = 'test-secret';
    ctx.env.LINE_REDIRECT_URI = 'http://localhost:5173/api/auth/line/callback';
    const start = await ctx.app.inject({ method: 'GET', url: '/auth/line/start?returnTo=%2Fcart' });
    const location = new URL(start.headers.location!);
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    const stateCookie = String(start.headers['set-cookie']).split(';')[0]!;
    const bad = await ctx.app.inject({ method: 'GET', url: '/auth/line/callback?code=x&state=wrong', headers: { cookie: stateCookie } });
    expect(bad.headers.location).toContain('line=error');
    const mock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const body = String(url).endsWith('/token') ? { id_token: 'test-id-token' } : { sub: 'U-test-subject' };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    try {
      const callback = await ctx.app.inject({ method: 'GET', url: '/auth/line/callback?code=x&state=' + location.searchParams.get('state'), headers: { cookie: stateCookie } });
      expect(callback.headers.location).toContain('line=ready');
      const cookies = callback.headers['set-cookie'] as unknown as string[];
      const pending = (Array.isArray(cookies) ? cookies : [cookies]).find(c => c.startsWith('sm_line_pending='))!.split(';')[0]!;
      const complete = await ctx.app.inject({ method: 'POST', url: '/auth/line/complete', headers: { cookie: pending }, payload: {} });
      expect(complete.json().status).toBe('needs_profile');
      const registered = await ctx.app.inject({ method: 'POST', url: '/auth/line/register', payload: {
        signupToken: complete.json().signupToken, nickname: 'Line resident', room: 'A-102', building: 'A', pdpaConsent: true,
      } });
      expect(registered.statusCode).toBe(201);
      expect(await ctx.db.user.findUnique({ where: { lineSubject: 'U-test-subject' } })).toBeTruthy();
    } finally { mock.mockRestore(); }
  });

});
