import {
  OTP_RESEND_SECONDS,
  OTP_TTL_SECONDS,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_SPECIALS,
  otpRequestBody,
  otpVerifyBody,
  emailOtpRequestBody,
  emailOtpVerifyBody,
  refreshBody,
  registerBody,
  type OtpRequestResponse,
  type OtpVerifyResponse,
  type RegisterResponse,
  type TokenPair,
} from '@sunnymart/shared';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { audit } from '../lib/audit.js';
import { hmac } from '../lib/crypto.js';
import { badRequest, forbidden, HttpError, unauthorized } from '../lib/errors.js';
import { adminAccounts } from '../lib/admin-accounts.js';
import { verifyTotp } from '../lib/totp.js';
import { channelUnavailable, otpService } from '../lib/otp.js';
import { verifyGoogleCredential } from '../lib/google.js';
import { hashPassword, validPassword, verifyPassword } from '../lib/password.js';
import { exchangeLineCode, LineLoginError, lineAuthorizeUrl, newLineState } from '../lib/line.js';
import { issueSession, rotateSession, revokeSession } from '../lib/session.js';
import { toMe } from './me.js';

const REFRESH_COOKIE = 'sm_refresh';
const cookieOptions = (production: boolean) =>
  `${REFRESH_COOKIE}=TOKEN; Path=/; HttpOnly; SameSite=${production ? 'None; Secure' : 'Lax'}; Max-Age=${60 * 24 * 60 * 60}`;
const cookieValue = (header?: string) => header?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${REFRESH_COOKIE}=`))?.slice(REFRESH_COOKIE.length + 1);
const cookieValueFor = (header: string | undefined, name: string) => {
  const value = header?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
  try { return value ? decodeURIComponent(value) : undefined; } catch { return undefined; }
};
// Default cookie path follows both /auth and the web proxy's /api/auth.
const publicSession = ({ accessToken, accessExpiresInSeconds, refreshToken }: TokenPair & { refreshToken: string }) => ({ accessToken, accessExpiresInSeconds, refreshToken });
const setRefreshCookie = (reply: { header: (name: string, value: string) => unknown }, token: string, production: boolean) =>
  reply.header('set-cookie', cookieOptions(production).replace('TOKEN', encodeURIComponent(token)));

export const authRoutes: FastifyPluginAsync = async (app) => {
  const { db, env, sms, mail, cipher, tokens } = app.deps;
  const allowedOrigins = env.WEB_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean);
  const assertBrowserOrigin = (origin?: string) => {
    if (origin && !allowedOrigins.includes(origin)) throw forbidden('invalid_origin', 'คำขอจาก origin นี้ไม่ได้รับอนุญาต');
  };
  const phoneHash = (e164: string) => hmac(env.PHONE_HASH_KEY, e164);
  const otp = otpService(db, env.PHONE_HASH_KEY);
  const requireLegacyPhoneLogin = () => {
    if (!env.ENABLE_LEGACY_PHONE_LOGIN) throw forbidden('phone_login_disabled', 'กรุณาเข้าสู่ระบบด้วยอีเมลหรือ Google');
  };
  const emailKey = (email: string) => hmac(env.PHONE_HASH_KEY, `login-email:${email}`);
  const resetKey = (email: string) => hmac(env.PHONE_HASH_KEY, `password-reset:${email}`);
  const passwordSchema = z.string().refine(validPassword, `รหัสผ่านต้องยาวไม่ต่ำกว่า ${PASSWORD_MIN_LENGTH} ตัวอักษร มี A–Z a–z 0–9 และอักขระพิเศษ เช่น ${PASSWORD_SPECIALS}`);
  const lineCookie = (name: string, value: string, age: number) =>
    `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${env.NODE_ENV === 'production' ? '; Secure' : ''}`;
  const lineConfig = () => {
    if (!env.LINE_CHANNEL_ID || !env.LINE_CHANNEL_SECRET || !env.LINE_REDIRECT_URI)
      throw forbidden('line_unavailable', 'ยังไม่ได้ตั้งค่า LINE Login');
    return { channelId: env.LINE_CHANNEL_ID, secret: env.LINE_CHANNEL_SECRET, redirectUri: env.LINE_REDIRECT_URI };
  };
  const safeReturn = (value: unknown) => typeof value === 'string' && /^\/(?!\/)[^\\\r\n]*$/.test(value) && !value.startsWith('/login') ? value : '/';
  const webOrigin = allowedOrigins[0]!;
  app.get('/providers', async () => ({ google: !!env.GOOGLE_CLIENT_ID, line: !!(env.LINE_CHANNEL_ID && env.LINE_CHANNEL_SECRET && env.LINE_REDIRECT_URI) }));

  /** Environment-only admin credentials; this login creates no User or Session row. */
  app.post('/admin/login', { config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } }, async (req) => {
    assertBrowserOrigin(req.headers.origin);
    const accounts = adminAccounts(env);
    if (!accounts.length) throw forbidden('admin_login_unavailable', 'ยังไม่ได้ตั้งค่าบัญชีแอดมินใน environment');
    const body = z.object({ username: z.string().trim().max(100), password: z.string().max(256), code: z.string().trim().max(10).optional() }).parse(req.body);
    const digest = (value: string) => createHash('sha256').update(value).digest();
    const account = accounts.find((a) => a.username === body.username);
    // Always do the same work whether or not the username exists.
    const passwordOk = account?.kind === 'main'
      ? timingSafeEqual(digest(body.password), digest(account.password))
      : await verifyPassword(body.password, account?.kind === 'hashed' ? account.passwordHash : null);
    if (!account || !passwordOk) throw unauthorized('ชื่อผู้ใช้หรือรหัสผ่านแอดมินไม่ถูกต้อง');
    if (account.totpSecret) {
      if (!body.code) throw new HttpError(401, 'totp_required', 'กรอกรหัส 6 หลักจากแอปยืนยันตัวตน');
      if (!verifyTotp(account.totpSecret, body.code)) throw new HttpError(401, 'totp_invalid', 'รหัส 6 หลักไม่ถูกต้องหรือหมดเวลาแล้ว');
    }
    await audit(db, { condoId: env.DEFAULT_CONDO_ID, actorId: null, action: 'admin.login', targetType: 'admin', after: { adminUsername: account.username, twoStep: !!account.totpSecret }, ip: req.ip });
    return { status: 'logged_in', username: account.username, accessToken: await tokens.signAdminAccess(account.username) };
  });

  app.get('/line/start', { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } }, async (req, reply) => {
    const config = lineConfig();
    const data = newLineState();
    const returnTo = safeReturn((req.query as { returnTo?: string }).returnTo);
    const cookie = await tokens.signLineData('line_state', { ...data, returnTo });
    reply.header('set-cookie', lineCookie('sm_line_state', cookie, 300));
    return reply.redirect(lineAuthorizeUrl(config, data));
  });

  app.get('/line/callback', async (req, reply) => {
    const redirect = (status: string, returnTo = '/', reason?: string) => reply.redirect(
      `${webOrigin}/#/login?${new URLSearchParams({ line: status, returnTo, ...(reason ? { reason } : {}) })}`,
    );
    const stateCookie = cookieValueFor(req.headers.cookie, 'sm_line_state');
    reply.header('set-cookie', lineCookie('sm_line_state', '', 0));
    let stage = 'invalid_response';
    try {
      if ((req.query as { error?: string }).error) {
        req.log.info({ stage: 'authorization_denied' }, 'LINE login unsuccessful');
        return redirect('error', '/', 'authorization_denied');
      }
      const query = z.object({ code: z.string().min(1), state: z.string().min(1) }).parse(req.query);
      stage = 'state_expired';
      const data = z.object({ state: z.string(), nonce: z.string(), verifier: z.string(), returnTo: z.string() })
        .parse(await tokens.verifyLineData(stateCookie ?? '', 'line_state'));
      stage = 'state_mismatch';
      if (query.state !== data.state) throw new Error('LINE state mismatch');
      stage = 'token_exchange';
      const subject = await exchangeLineCode(lineConfig(), query.code, data.verifier, data.nonce);
      stage = 'session_creation';
      const pending = await tokens.signLineData('line_pending', { subject });
      reply.header('set-cookie', lineCookie('sm_line_pending', pending, 300));
      return redirect('ready', safeReturn(data.returnTo));
    } catch (err) {
      const reason = err instanceof LineLoginError ? err.stage : stage;
      req.log.warn({ stage: reason }, 'LINE login unsuccessful');
      return redirect('error', '/', reason);
    }
  });

  app.post('/line/complete', async (req, reply) => {
    assertBrowserOrigin(req.headers.origin);
    const pending = cookieValueFor(req.headers.cookie, 'sm_line_pending');
    const data = await tokens.verifyLineData(pending ?? '', 'line_pending').catch(() => { throw unauthorized('LINE Login หมดเวลา กรุณาลองใหม่'); });
    const subject = z.string().min(1).parse(data.subject);
    const user = await db.user.findUnique({ where: { lineSubject: subject }, include: { condo: true } });
    reply.header('set-cookie', lineCookie('sm_line_pending', '', 0));
    if (!user) return { status: 'needs_profile', signupToken: await tokens.signLineData('line_signup', { subject }) };
    if (user.status !== 'active') throw forbidden('account_unavailable', 'บัญชีนี้ไม่สามารถเข้าสู่ระบบได้');
    const pair = await issueSession(app.deps, user, req.headers['user-agent']);
    setRefreshCookie(reply, pair.refreshToken, env.NODE_ENV === 'production');
    await audit(db, { condoId: user.condoId, actorId: user.id, action: 'auth.login', targetType: 'user', targetId: user.id, ip: req.ip });
    return { status: 'logged_in', me: toMe(user, env), ...publicSession(pair) };
  });

  app.post('/line/register', { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req, reply) => {
    assertBrowserOrigin(req.headers.origin);
    const body = registerBody.parse(req.body);
    const data = await tokens.verifyLineData(body.signupToken, 'line_signup').catch(() => { throw unauthorized('LINE Login หมดเวลา กรุณาลองใหม่'); });
    const subject = z.string().min(1).parse(data.subject);
    if (await db.user.findUnique({ where: { lineSubject: subject } })) throw badRequest('already_registered', 'บัญชี LINE นี้สมัครแล้ว');
    const user = await db.user.create({ data: {
      condoId: env.DEFAULT_CONDO_ID, lineSubject: subject, nickname: body.nickname, room: body.room,
      building: body.building, pdpaConsentAt: new Date(),
    }, include: { condo: true } });
    const pair = await issueSession(app.deps, user, req.headers['user-agent']);
    setRefreshCookie(reply, pair.refreshToken, env.NODE_ENV === 'production');
    reply.status(201);
    return { me: toMe(user, env), ...publicSession(pair) };
  });

  app.post('/password/login', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req, reply) => {
    assertBrowserOrigin(req.headers.origin);
    const { email, password } = emailOtpRequestBody.extend({ password: z.string().max(PASSWORD_MAX_LENGTH) }).parse(req.body);
    const user = await db.user.findUnique({ where: { email }, include: { condo: true } });
    if (!(await verifyPassword(password, user?.passwordHash ?? null)) || !user || user.status !== 'active' || !user.emailVerifiedAt)
      throw unauthorized('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
    const pair = await issueSession(app.deps, user, req.headers['user-agent']);
    await audit(db, { condoId: user.condoId, actorId: user.id, action: 'auth.login', targetType: 'user', targetId: user.id, ip: req.ip });
    setRefreshCookie(reply, pair.refreshToken, env.NODE_ENV === 'production');
    return { status: 'logged_in', me: toMe(user, env), ...publicSession(pair) };
  });

  app.post('/password/reset/request', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    assertBrowserOrigin(req.headers.origin);
    const { email } = emailOtpRequestBody.parse(req.body);
    if (!mail.enabled) throw channelUnavailable('email', 'password_reset', email, req.log);
    const code = await otp.send(resetKey(email), { channel: 'email', purpose: 'password_reset', target: email, deliver: (c) => mail.sendOtp(email, c), log: req.log });
    return { expiresInSeconds: OTP_TTL_SECONDS, resendInSeconds: OTP_RESEND_SECONDS, ...(mail.exposesCode ? { devCode: code } : {}) };
  });

  app.post('/password/reset/verify', { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req) => {
    assertBrowserOrigin(req.headers.origin);
    const { email, code, password } = emailOtpVerifyBody.extend({ password: passwordSchema }).parse(req.body);
    await otp.consume(resetKey(email), code);
    const user = await db.user.findUnique({ where: { email } });
    if (!user || user.status !== 'active' || !user.emailVerifiedAt) throw badRequest('reset_failed', 'ไม่สามารถเปลี่ยนรหัสผ่านได้');
    const passwordHash = await hashPassword(password);
    await db.$transaction([
      db.user.update({ where: { id: user.id }, data: { passwordHash } }),
      db.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    return { ok: true };
  });

  const finishEmailLogin = async (email: string, subject: string | undefined, req: Parameters<typeof app.authenticate>[0], reply: { header: (name: string, value: string) => unknown }) => {
    const bySubject = subject ? await db.user.findUnique({ where: { googleSubject: subject }, include: { condo: true } }) : null;
    const byEmail = await db.user.findUnique({ where: { email }, include: { condo: true } });
    let user = bySubject ?? byEmail;
    if (!user) return { status: 'needs_profile' as const, signupToken: await tokens.signEmailSignup(email, subject) };
    if (user.status !== 'active' || !user.emailVerifiedAt) throw forbidden('account_unavailable', 'บัญชีนี้ไม่สามารถเข้าสู่ระบบได้');
    if (subject && !bySubject) {
      if (user.googleSubject && user.googleSubject !== subject) throw forbidden('identity_conflict', 'บัญชี Google นี้เชื่อมต่อกับบัญชีอื่นแล้ว');
      user = await db.user.update({ where: { id: user.id }, data: { googleSubject: subject }, include: { condo: true } });
    }
    const pair = await issueSession(app.deps, user, req.headers['user-agent']);
    await audit(db, { condoId: user.condoId, actorId: user.id, action: 'auth.login', targetType: 'user', targetId: user.id, ip: req.ip });
    setRefreshCookie(reply, pair.refreshToken, env.NODE_ENV === 'production');
    return { status: 'logged_in' as const, me: toMe(user, env), ...publicSession(pair) };
  };

  app.post('/email/request', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    assertBrowserOrigin(req.headers.origin);
    const { email } = emailOtpRequestBody.parse(req.body);
    if (!mail.enabled) throw channelUnavailable('email', 'email_login', email, req.log);
    const code = await otp.send(emailKey(email), { channel: 'email', purpose: 'email_login', target: email, deliver: (c) => mail.sendOtp(email, c), log: req.log });
    return { expiresInSeconds: OTP_TTL_SECONDS, resendInSeconds: OTP_RESEND_SECONDS, ...(mail.exposesCode ? { devCode: code } : {}) };
  });

  app.post('/email/verify', { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req, reply) => {
    assertBrowserOrigin(req.headers.origin);
    const { email, code } = emailOtpVerifyBody.parse(req.body);
    await otp.consume(emailKey(email), code);
    return finishEmailLogin(email, undefined, req, reply);
  });

  app.post('/google', { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } }, async (req, reply) => {
    assertBrowserOrigin(req.headers.origin);
    if (!env.GOOGLE_CLIENT_ID) throw forbidden('google_unavailable', 'ยังไม่ได้ตั้งค่า Google Login');
    const { credential } = z.object({ credential: z.string().min(1).max(10000) }).parse(req.body);
    const { email, subject } = await verifyGoogleCredential(credential, env.GOOGLE_CLIENT_ID);
    return finishEmailLogin(email, subject, req, reply);
  });

  app.post('/email/register', { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req, reply) => {
    assertBrowserOrigin(req.headers.origin);
    const body = registerBody.extend({ password: passwordSchema.optional() }).parse(req.body);
    const identity = await tokens.verifyEmailSignup(body.signupToken).catch(() => { throw unauthorized('การยืนยันอีเมลหมดเวลา กรุณาลองใหม่'); });
    const email = emailOtpRequestBody.parse(identity).email;
    const condo = await db.condo.findUnique({ where: { id: env.DEFAULT_CONDO_ID } });
    if (!condo) throw new Error('Default condo is missing');
    const passwordHash = body.password ? await hashPassword(body.password) : undefined;
    const user = await db.$transaction(async (tx) => {
      if (await tx.user.findUnique({ where: { email } })) throw badRequest('already_registered', 'อีเมลนี้สมัครแล้ว กรุณาเข้าสู่ระบบ');
      const u = await tx.user.create({
        data: { condoId: condo.id, email, emailVerifiedAt: new Date(), googleSubject: identity.googleSubject, passwordHash, nickname: body.nickname,
          room: body.room, building: body.building, pdpaConsentAt: new Date() },
        include: { condo: true },
      });
      await audit(tx, { condoId: condo.id, actorId: u.id, action: 'user.register', targetType: 'user', targetId: u.id, ip: req.ip });
      return u;
    });
    const pair = await issueSession(app.deps, user, req.headers['user-agent']);
    reply.status(201);
    setRefreshCookie(reply, pair.refreshToken, env.NODE_ENV === 'production');
    return { me: toMe(user, env), ...publicSession(pair) };
  });

  // Step 1: send a 6-digit code by SMS.
  app.post('/otp/request', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    requireLegacyPhoneLogin();
    const { phone } = otpRequestBody.parse(req.body);
    if (!sms.enabled) throw channelUnavailable('sms', 'login', phone, req.log);
    const code = await otp.send(phoneHash(phone), { channel: 'sms', purpose: 'login', target: phone, deliver: (c) => sms.sendOtp(phone, c), log: req.log });
    const res: OtpRequestResponse = { expiresInSeconds: OTP_TTL_SECONDS, resendInSeconds: OTP_RESEND_SECONDS };
    if (sms.exposesCode) res.devCode = code;
    return res;
  });

  // Step 2: check the code. Existing residents are logged in; new phones get a signup token.
  app.post('/otp/verify', { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req, reply): Promise<OtpVerifyResponse> => {
    requireLegacyPhoneLogin();
    const { phone, code } = otpVerifyBody.parse(req.body);
    const ph = phoneHash(phone);
    await otp.consume(ph, code);

    const user = await db.user.findUnique({ where: { phoneHash: ph }, include: { condo: true } });
    if (!user || user.status === 'deleted') {
      const signupToken = await tokens.signSignup(ph, cipher.encrypt(phone), phone.slice(-4));
      return { status: 'needs_profile', signupToken };
    }
    if (user.status === 'suspended') throw forbidden('suspended', 'บัญชีนี้ถูกพักการใช้งาน ติดต่อแอดมินคอนโด');

    const pair = await issueSession(app.deps, user, req.headers['user-agent']);
    await audit(db, { condoId: user.condoId, actorId: user.id, action: 'auth.login', targetType: 'user', targetId: user.id, ip: req.ip });
    setRefreshCookie(reply, pair.refreshToken, env.NODE_ENV === 'production');
    return { status: 'logged_in', me: toMe(user, env), ...publicSession(pair) };
  });

  // Step 3 (new phones only): nickname, room, building, PDPA consent. Usable immediately, no approval.
  app.post('/register', async (req, reply): Promise<RegisterResponse> => {
    requireLegacyPhoneLogin();
    const body = registerBody.parse(req.body);
    let signup;
    try {
      signup = await tokens.verifySignup(body.signupToken);
    } catch {
      throw unauthorized('ยืนยันเบอร์หมดเวลาแล้ว กรุณาขอรหัส OTP ใหม่');
    }

    const condo = await db.condo.findUnique({ where: { id: env.DEFAULT_CONDO_ID } });
    if (!condo) throw new Error(`default condo ${env.DEFAULT_CONDO_ID} is missing — run the seed`);

    const user = await db.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { phoneHash: signup.phoneHash } });
      if (existing && existing.status !== 'deleted') throw badRequest('already_registered', 'เบอร์นี้สมัครแล้ว กรุณาเข้าสู่ระบบ');
      // A number that belonged to a deleted profile keeps that profile's unpaid strikes.
      const previous = await tx.user.findMany({
        where: { status: 'deleted', phoneHash: { startsWith: `deleted:${signup.phoneHash}:` } },
        select: { id: true, unpaidStrikes: true },
      });
      const unpaidStrikes = previous.reduce((n, p) => Math.max(n, p.unpaidStrikes), 0);
      const data = {
        condoId: condo.id,
        phoneHash: signup.phoneHash,
        phoneEnc: signup.phoneEnc,
        phoneLast4: signup.phoneLast4,
        nickname: body.nickname,
        room: body.room,
        building: body.building,
        status: 'active' as const,
        unpaidStrikes,
        pdpaConsentAt: new Date(),
        deletedAt: null,
      };
      const u = existing
        ? await tx.user.update({ where: { id: existing.id }, data, include: { condo: true } })
        : await tx.user.create({ data, include: { condo: true } });
      await audit(tx, {
        condoId: condo.id,
        actorId: u.id,
        action: 'user.register',
        targetType: 'user',
        targetId: u.id,
        after: { nickname: u.nickname, building: u.building, ...(previous.length ? { previousDeletedUserIds: previous.map((p) => p.id), unpaidStrikes } : {}) },
        ip: req.ip,
      });
      return u;
    });

    const pair = await issueSession(app.deps, user, req.headers['user-agent']);
    reply.status(201);
    setRefreshCookie(reply, pair.refreshToken, env.NODE_ENV === 'production');
    return { me: toMe(user, env), ...publicSession(pair) };
  });

  app.post('/refresh', async (req, reply) => {
    assertBrowserOrigin(req.headers.origin);
    const bodyToken = refreshBody.safeParse(req.body).data?.refreshToken;
    const refreshToken = cookieValue(req.headers.cookie) ?? bodyToken;
    if (!refreshToken) throw unauthorized();
    const pair = await rotateSession(app.deps, refreshToken);
    setRefreshCookie(reply, pair.refreshToken, env.NODE_ENV === 'production');
    return publicSession(pair);
  });

  app.post('/logout', async (req, reply) => {
    assertBrowserOrigin(req.headers.origin);
    const bodyToken = refreshBody.safeParse(req.body).data?.refreshToken;
    const refreshToken = cookieValue(req.headers.cookie) ?? bodyToken;
    if (refreshToken) await revokeSession(app.deps, refreshToken);
    reply.header('set-cookie', `${REFRESH_COOKIE}=; Path=/; HttpOnly; SameSite=${env.NODE_ENV === 'production' ? 'None; Secure' : 'Lax'}; Max-Age=0`);
    return reply.status(204).send();
  });
};
