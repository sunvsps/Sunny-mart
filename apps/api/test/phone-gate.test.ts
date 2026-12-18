import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { safeProviderReply, ThsmsSms, toThaiLocal } from '../src/lib/sms.js';
import { resident, setupApp } from './helpers.js';

let ctx: Awaited<ReturnType<typeof setupApp>>;
beforeEach(async () => {
  if (ctx) { await ctx.app.close(); await ctx.db.$disconnect(); }
  ctx = await setupApp();
});
afterAll(async () => { if (ctx) { await ctx.app.close(); await ctx.db.$disconnect(); } });

/** Signs up by email, so the resident has no phone yet. */
async function emailResident(app: typeof ctx.app, email: string) {
  const request = await app.inject({ method: 'POST', url: '/auth/email/request', payload: { email } });
  const verify = await app.inject({ method: 'POST', url: '/auth/email/verify', payload: { email, code: request.json().devCode } });
  const reg = await app.inject({
    method: 'POST', url: '/auth/email/register',
    payload: { signupToken: verify.json().signupToken, nickname: 'Mail', room: 'B-202', building: 'B', pdpaConsent: true },
  });
  const auth = { authorization: `Bearer ${reg.json().accessToken}` };
  const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) => app.inject({ method, url, headers: auth, ...(payload ? { payload } : {}) });
  return { me: reg.json().me, call };
}

const shopBody = { name: 'ครัวเมล', category: 'อาหาร', paymentMethod: 'promptpay', promptpayId: '0811111111', promptpayName: 'เมล', zones: ['A'], hours: null, photoUrl: '/files/public/s.jpg' };
const listingBody = { kind: 'used', title: 'พัดลม', description: 'ใช้งานได้', category: 'ของใช้ในบ้าน', condition: 'good', priceSatang: 20000, qty: 1, pickup: ['A'], photoUrls: ['/files/public/f.jpg'], confirmNotBanned: true };

describe('phone OTP before selling, opening a shop or ordering food', () => {
  it('blocks an email-only resident until a phone is verified, then lets them through', async () => {
    const u = await emailResident(ctx.app, 'mail@example.com');
    expect(u.me).toMatchObject({ phoneVerified: false, mustVerifyPhone: true });

    for (const [url, body] of [['/my/shop', shopBody], ['/checkout', {}], ['/my/listings', listingBody], ['/my/listings/batch', { listings: [listingBody] }]] as const) {
      const res = await u.call('POST', url, body);
      expect(res.statusCode, url).toBe(403);
      expect(res.json().error.code).toBe('phone_unverified');
    }

    const req = await u.call('POST', '/me/phone/request', { phone: '0899999999' });
    const me = await u.call('POST', '/me/phone/verify', { phone: '0899999999', code: req.json().devCode });
    expect(me.json()).toMatchObject({ phoneVerified: true, mustVerifyPhone: false });
    expect((await u.call('POST', '/my/shop', shopBody)).statusCode).toBe(201);
  });

  it('lets a resident without a phone buy a second-hand listing', async () => {
    const seller = await resident(ctx.app, '0811111111', 'ผู้ขาย');
    const created = await seller.call('POST', '/my/listings', listingBody);
    expect(created.statusCode).toBe(201);
    const buyer = await emailResident(ctx.app, 'buyer@example.com');
    const order = await buyer.call('POST', `/listings/${created.json().id}/order`, { qty: 1, zone: 'A' });
    expect(order.statusCode).toBe(201);
  });

  it('keeps residents who signed up by phone verified', async () => {
    const u = await resident(ctx.app, '0822222222', 'โทร');
    expect(u.me).toMatchObject({ phoneVerified: true, mustVerifyPhone: false });
  });

  it('turns the gate off with REQUIRE_PHONE_OTP=false or while SMS is disabled', async () => {
    for (const override of [{ REQUIRE_PHONE_OTP: false }, { SMS_PROVIDER: 'disabled' as const }]) {
      const app = await buildApp({ env: { ...ctx.env, ...override }, db: ctx.db, storage: ctx.storage, logger: false });
      const request = await ctx.app.inject({ method: 'POST', url: '/auth/email/request', payload: { email: `${Object.keys(override)[0]}@example.com` } });
      const verify = await ctx.app.inject({ method: 'POST', url: '/auth/email/verify', payload: { email: `${Object.keys(override)[0]}@example.com`, code: request.json().devCode } });
      const reg = await app.inject({ method: 'POST', url: '/auth/email/register', payload: { signupToken: verify.json().signupToken, nickname: 'Off', room: 'A-1', building: 'A', pdpaConsent: true } });
      expect(reg.json().me).toMatchObject({ phoneVerified: false, mustVerifyPhone: false });
      const shop = await app.inject({ method: 'POST', url: '/my/shop', headers: { authorization: `Bearer ${reg.json().accessToken}` }, payload: shopBody });
      expect(shop.statusCode).toBe(201);
      await app.close();
    }
  });
});

describe('THSMS sender', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts the code to thsms.org with the API key and the local number', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await new ThsmsSms('tok', 'TalatLB').sendOtp('+66812345678', '123456');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.thsms.org/v1/sms/send');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('tok');
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({ sender_name: 'TalatLB', recipient: '0812345678', message: expect.stringContaining('123456'), message_type: 'superfast' });
    expect(body.message).toContain('123456');
  });

  it('fails loudly when THSMS refuses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    await expect(new ThsmsSms('bad', 'X').sendOtp('+66812345678', '1')).rejects.toThrow('HTTP 401');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 200 })));
    await expect(new ThsmsSms('tok', 'X').sendOtp('+66812345678', '1')).rejects.toThrow('rejected');
    expect(toThaiLocal('+66912345678')).toBe('0912345678');
  });

  it('puts the provider reason in the error, with numbers masked', async () => {
    const reply = JSON.stringify({ success: false, message: 'Invalid sender name', recipients: ['0812345678'] });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(reply, { status: 400 })));
    const err = await new ThsmsSms('tok', 'X').sendOtp('+66812345678', '123456').catch((e: Error) => e);
    expect(String(err)).toContain('HTTP 400');
    expect(String(err)).toContain('Invalid sender name');
    expect(String(err)).not.toContain('812345678');
    expect(safeProviderReply('code 123456 to 0812345678')).toBe('code #### to ####');
  });
});
