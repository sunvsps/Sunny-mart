import {
  OTP_RESEND_SECONDS,
  OTP_TTL_SECONDS,
  otpRequestBody,
  otpVerifyBody,
  refreshBody,
  registerBody,
  type OtpRequestResponse,
  type OtpVerifyResponse,
  type RegisterResponse,
} from '@sunnymart/shared';
import type { FastifyPluginAsync } from 'fastify';
import { audit } from '../lib/audit.js';
import { hmac } from '../lib/crypto.js';
import { badRequest, forbidden, unauthorized } from '../lib/errors.js';
import { otpService } from '../lib/otp.js';
import { issueSession, rotateSession, revokeSession } from '../lib/session.js';
import { toMe } from './me.js';

export const authRoutes: FastifyPluginAsync = async (app) => {
  const { db, env, sms, cipher, tokens } = app.deps;
  const phoneHash = (e164: string) => hmac(env.PHONE_HASH_KEY, e164);
  const otp = otpService(db, env.PHONE_HASH_KEY);

  // Step 1: send a 6-digit code by SMS.
  app.post('/otp/request', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    const { phone } = otpRequestBody.parse(req.body);
    const code = await otp.issue(phoneHash(phone));
    await sms.sendOtp(phone, code);
    const res: OtpRequestResponse = { expiresInSeconds: OTP_TTL_SECONDS, resendInSeconds: OTP_RESEND_SECONDS };
    if (sms.exposesCode) res.devCode = code;
    return res;
  });

  // Step 2: check the code. Existing residents are logged in; new phones get a signup token.
  app.post('/otp/verify', { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req): Promise<OtpVerifyResponse> => {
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
    return { status: 'logged_in', me: toMe(user), ...pair };
  });

  // Step 3 (new phones only): nickname, room, building, PDPA consent. Usable immediately, no approval.
  app.post('/register', async (req, reply): Promise<RegisterResponse> => {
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
      const data = {
        condoId: condo.id,
        phoneHash: signup.phoneHash,
        phoneEnc: signup.phoneEnc,
        phoneLast4: signup.phoneLast4,
        nickname: body.nickname,
        room: body.room,
        building: body.building,
        status: 'active' as const,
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
        after: { nickname: u.nickname, room: u.room, building: u.building },
        ip: req.ip,
      });
      return u;
    });

    const pair = await issueSession(app.deps, user, req.headers['user-agent']);
    reply.status(201);
    return { me: toMe(user), ...pair };
  });

  app.post('/refresh', async (req) => {
    const { refreshToken } = refreshBody.parse(req.body);
    return rotateSession(app.deps, refreshToken);
  });

  app.post('/logout', async (req, reply) => {
    const { refreshToken } = refreshBody.parse(req.body);
    await revokeSession(app.deps, refreshToken);
    return reply.status(204).send();
  });
};
