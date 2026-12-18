import {
  BUILDINGS,
  OTP_RESEND_SECONDS,
  OTP_TTL_SECONDS,
  deleteMeBody,
  emailOtpRequestBody,
  emailOtpVerifyBody,
  maskPhone,
  promptpaySchema,
  otpRequestBody,
  otpVerifyBody,
  type Me,
  type OtpRequestResponse,
} from '@sunnymart/shared';
import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { Condo, User } from '../db.js';
import { audit } from '../lib/audit.js';
import { hmac } from '../lib/crypto.js';
import { conflict } from '../lib/errors.js';
import { channelUnavailable, maskTarget, otpService } from '../lib/otp.js';
import { isPhoneVerified, mustVerifyPhone } from '../lib/verified.js';
import type { Env } from '../env.js';

/** Days after a user's last finished order before they may delete their profile. */
export const DELETE_COOLDOWN_DAYS = 7;

/**
 * What a deleted profile looked like, kept in the audit log for fraud follow-up (admin only).
 * The full phone and bank account are not copied here: they stay encrypted on the user row.
 */
export const deletedSnapshot = (u: User) => ({
  nickname: u.nickname,
  room: u.room,
  building: u.building,
  phoneLast4: u.phoneLast4,
  email: u.email,
  lineId: u.lineId,
  promptpayId: u.promptpayId,
  bankName: u.bankName,
  bankAccountName: u.bankAccountName,
  avatarUrl: u.avatarUrl,
  hadGoogleLogin: Boolean(u.googleSubject),
  hadLineLogin: Boolean(u.lineSubject),
  unpaidStrikes: u.unpaidStrikes,
  memberSince: u.createdAt.toISOString(),
});

type MeEnv = Pick<Env, 'REQUIRE_PHONE_OTP' | 'SMS_PROVIDER' | 'NODE_ENV' | 'BREVO_API_KEY' | 'BREVO_SENDER_EMAIL'>;

/** Which OTP channels can deliver a code, so the app can say so instead of failing on send. Mirrors app.ts. */
export const otpChannels = (env: MeEnv) => ({
  sms: env.SMS_PROVIDER !== 'disabled',
  email: Boolean(env.BREVO_API_KEY && env.BREVO_SENDER_EMAIL) || env.NODE_ENV !== 'production',
});

export const toMe = (u: User & { condo: Condo }, env: MeEnv): Me => ({
  id: u.id,
  condoId: u.condoId,
  condoName: u.condo.name,
  nickname: u.nickname,
  room: u.room,
  building: u.building,
  role: u.role,
  status: u.status,
  phoneMasked: u.phoneLast4 ? maskPhone(u.phoneLast4) : '—',
  phoneVerified: isPhoneVerified(u),
  mustVerifyPhone: mustVerifyPhone(env, u),
  email: u.emailVerifiedAt ? u.email : null,
  otpChannels: otpChannels(env),
  avatarUrl: u.avatarUrl,
});

const updateMeBody = z.object({
  nickname: z.string().trim().min(1).max(30).optional(),
  room: z.string().trim().min(1).max(12).optional(),
  building: z.enum(BUILDINGS).optional(),
  /** Already-cropped photo uploaded through /uploads. */
  avatarUrl: z.string().max(300).nullable().optional(),
});

/**
 * หน้า "ฉัน": profile, phone change (SMS OTP), email (email OTP) and deleting the profile.
 * Codes for a phone change go to the NEW number; codes for email go to the new address.
 */
export const meRoutes: FastifyPluginAsync = async (app) => {
  const { db, env, sms, mail, cipher } = app.deps;
  const otp = otpService(db, env.PHONE_HASH_KEY);
  const phoneHash = (e164: string) => hmac(env.PHONE_HASH_KEY, e164);
  const emailKey = (email: string) => hmac(env.PHONE_HASH_KEY, `email:${email}`);
  // Its own key, so a phone-change code is never accepted by /auth/otp/verify (and vice versa)
  // and the two flows do not share one resend wait and hourly limit.
  const changePhoneKey = (e164: string) => hmac(env.PHONE_HASH_KEY, `change-phone:${e164}`);
  const sent = (code: string, exposes: boolean): OtpRequestResponse => ({
    expiresInSeconds: OTP_TTL_SECONDS,
    resendInSeconds: OTP_RESEND_SECONDS,
    ...(exposes ? { devCode: code } : {}),
  });
  const reload = (id: string) => db.user.findUniqueOrThrow({ where: { id }, include: { condo: true } });

  app.get('/me', { preHandler: app.authenticate }, async (req) => toMe(await reload(req.user!.id), env));
  app.get('/me/payment-settings', { preHandler: app.authenticate }, async (req) => {
    const user = await db.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    return { promptpayId: user.promptpayId, bankName: user.bankName, bankAccountName: user.bankAccountName, bankAccountNumber: user.bankAccountEnc ? cipher.decrypt(user.bankAccountEnc) : '' };
  });
  app.put('/me/payment-settings', { preHandler: app.authenticate }, async (req) => {
    const body = z.object({
      promptpayId: promptpaySchema.nullable().optional(),
      bankName: z.string().trim().max(80).nullable().optional(),
      bankAccountName: z.string().trim().max(100).nullable().optional(),
      bankAccountNumber: z.string().trim().max(40).nullable().optional(),
    }).parse(req.body);
    const data: Record<string, unknown> = {};
    if (body.promptpayId !== undefined) data.promptpayId = body.promptpayId;
    if (body.bankName !== undefined) data.bankName = body.bankName || null;
    if (body.bankAccountName !== undefined) data.bankAccountName = body.bankAccountName || null;
    if (body.bankAccountNumber !== undefined) data.bankAccountEnc = body.bankAccountNumber ? cipher.encrypt(body.bankAccountNumber) : null;
    const user = await db.user.update({ where: { id: req.user!.id }, data });
    return { promptpayId: user.promptpayId, bankName: user.bankName, bankAccountName: user.bankAccountName, bankAccountNumber: user.bankAccountEnc ? cipher.decrypt(user.bankAccountEnc) : '' };
  });
  app.get('/me/trust', { preHandler: app.authenticate }, async (req) => {
    const userId = req.user!.id;
    const [completedOrders, completedBookings, reviews, reports] = await Promise.all([
      db.order.count({ where: { buyerId: userId, status: 'completed' } }),
      db.booking.count({ where: { buyerId: userId, status: 'done' } }),
      db.review.count({ where: { reviewerId: userId } }),
      db.report.count({ where: { reporterId: userId, status: { in: ['open', 'reviewing'] } } }),
    ]);
    return { phoneVerified: isPhoneVerified(req.user!), completedOrders, completedBookings, reviews, openReports: reports, joinedAt: req.user!.createdAt };
  });

  app.patch('/me', { preHandler: app.authenticate }, async (req) => {
    const body = updateMeBody.parse(req.body);
    const before = req.user!;
    const user = await db.user.update({ where: { id: before.id }, data: body, include: { condo: true } });
    await audit(db, {
      condoId: user.condoId,
      actorId: user.id,
      action: 'user.update_profile',
      targetType: 'user',
      targetId: user.id,
      before: { nickname: before.nickname, building: before.building, avatarUrl: before.avatarUrl },
      after: body,
      ip: req.ip,
    });
    return toMe(user, env);
  });

  // ───── phone change: SMS OTP to the new number ─────

  app.post('/me/phone/request', { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    const { phone } = otpRequestBody.parse(req.body);
    const ph = phoneHash(phone);
    const refuse = (code: string, message: string) => {
      req.log.info({ otp: { channel: 'sms', purpose: 'change_phone', to: maskTarget(phone), result: code } }, `OTP sms not sent: ${code}`);
      return conflict(code, message);
    };
    if (ph === req.user!.phoneHash) throw refuse('same_phone', 'นี่คือเบอร์ปัจจุบันของคุณอยู่แล้ว');
    const taken = await db.user.findUnique({ where: { phoneHash: ph } });
    if (taken && taken.status !== 'deleted') throw refuse('phone_taken', 'เบอร์นี้มีบัญชีในแอปแล้ว');
    if (!sms.enabled) throw channelUnavailable('sms', 'change_phone', phone, req.log);
    const code = await otp.send(changePhoneKey(phone), { channel: 'sms', purpose: 'change_phone', target: phone, deliver: (c) => sms.sendOtp(phone, c), log: req.log });
    return sent(code, sms.exposesCode);
  });

  app.post('/me/phone/verify', { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req) => {
    const { phone, code } = otpVerifyBody.parse(req.body);
    const ph = phoneHash(phone);
    await otp.consume(changePhoneKey(phone), code);
    const me = req.user!;
    await db.$transaction(async (tx) => {
      const taken = await tx.user.findUnique({ where: { phoneHash: ph } });
      if (taken && taken.id !== me.id) {
        if (taken.status !== 'deleted') throw conflict('phone_taken', 'เบอร์นี้มีบัญชีในแอปแล้ว');
        // A deleted profile still holds the hash; free it so the number can move here.
        await tx.user.update({ where: { id: taken.id }, data: { phoneHash: `deleted:${randomUUID()}` } });
      }
      await tx.user.update({ where: { id: me.id }, data: { phoneHash: ph, phoneEnc: cipher.encrypt(phone), phoneLast4: phone.slice(-4) } });
      await audit(tx, { condoId: me.condoId, actorId: me.id, action: 'user.change_phone', targetType: 'user', targetId: me.id, before: { phoneLast4: me.phoneLast4 }, after: { phoneLast4: phone.slice(-4) }, ip: req.ip });
    });
    return toMe(await reload(me.id), env);
  });

  // ───── email: OTP to the new address ─────

  app.post('/me/email/request', { preHandler: app.authenticate, config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    const { email } = emailOtpRequestBody.parse(req.body);
    const refuse = (code: string, message: string) => {
      req.log.info({ otp: { channel: 'email', purpose: 'change_email', to: maskTarget(email), result: code } }, `OTP email not sent: ${code}`);
      return conflict(code, message);
    };
    if (req.user!.emailVerifiedAt && req.user!.email === email) throw refuse('same_email', 'นี่คืออีเมลปัจจุบันของคุณอยู่แล้ว');
    const taken = await db.user.findUnique({ where: { email } });
    if (taken && taken.id !== req.user!.id && taken.emailVerifiedAt && taken.status !== 'deleted') throw refuse('email_taken', 'อีเมลนี้ใช้กับบัญชีอื่นแล้ว');
    if (!mail.enabled) throw channelUnavailable('email', 'change_email', email, req.log);
    const code = await otp.send(emailKey(email), { channel: 'email', purpose: 'change_email', target: email, deliver: (c) => mail.sendOtp(email, c), log: req.log });
    return sent(code, mail.exposesCode);
  });

  app.post('/me/email/verify', { preHandler: app.authenticate, config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req) => {
    const { email, code } = emailOtpVerifyBody.parse(req.body);
    await otp.consume(emailKey(email), code);
    const me = req.user!;
    await db.$transaction(async (tx) => {
      const taken = await tx.user.findUnique({ where: { email } });
      if (taken && taken.id !== me.id) {
        if (taken.emailVerifiedAt && taken.status !== 'deleted') throw conflict('email_taken', 'อีเมลนี้ใช้กับบัญชีอื่นแล้ว');
        await tx.user.update({ where: { id: taken.id }, data: { email: null, emailVerifiedAt: null } });
      }
      await tx.user.update({ where: { id: me.id }, data: { email, emailVerifiedAt: new Date() } });
      await audit(tx, { condoId: me.condoId, actorId: me.id, action: 'user.change_email', targetType: 'user', targetId: me.id, ip: req.ip });
    });
    return toMe(await reload(me.id), env);
  });

  // ───── delete profile ─────

  /**
   * Hides the name, photo, email and PromptPay from other residents, closes the user's shop
   * and listings, and signs out every device. Orders stay for the other party's records but
   * show the anonymous name.
   *
   * Anti-fraud: nothing that identifies the person is thrown away. Before the profile is
   * blanked, a snapshot (name, room, contact, payout details, strikes) goes into the audit
   * log, the encrypted phone and bank account stay on the row, and the phone hash is kept
   * inside the "deleted:" placeholder so the same number signing up again inherits its
   * unpaid strikes. Deletion is also refused for DELETE_COOLDOWN_DAYS after the last order,
   * so a buyer or seller cannot finish a deal and vanish before the other side can report.
   * All of this is kept for 1 year after deletion (signup consent), then purged by runJobs.
   */
  app.post('/me/delete', { preHandler: app.authenticate }, async (req, reply) => {
    deleteMeBody.parse(req.body);
    const me = req.user!;
    const open = await db.order.count({
      where: { status: { in: ['pending', 'accepted', 'dropped'] }, OR: [{ buyerId: me.id }, { shop: { ownerId: me.id } }, { listing: { sellerId: me.id } }] },
    });
    if (open) throw conflict('open_orders', `ยังมีออเดอร์ค้าง ${open} รายการ ต้องจบก่อนถึงลบโปรไฟล์ได้`);
    const bookings = await db.booking.count({
      where: { status: { in: ['pending', 'confirmed'] }, OR: [{ buyerId: me.id }, { provider: { ownerId: me.id } }] },
    });
    if (bookings) throw conflict('open_bookings', `ยังมีการจองบริการค้าง ${bookings} รายการ ต้องจบก่อนถึงลบโปรไฟล์ได้`);
    const full = await db.user.findUniqueOrThrow({ where: { id: me.id } });
    if (full.unpaidStrikes > 0) throw conflict('unpaid_strikes', 'บัญชีนี้มีประวัติไม่จ่ายเงิน ติดต่อแอดมินคอนโดก่อนลบโปรไฟล์');
    const since = new Date(Date.now() - DELETE_COOLDOWN_DAYS * 86_400_000);
    const recent = await db.order.findFirst({
      where: { endedAt: { gte: since }, OR: [{ buyerId: me.id }, { shop: { ownerId: me.id } }, { listing: { sellerId: me.id } }] },
      orderBy: { endedAt: 'desc' },
      select: { endedAt: true },
    });
    if (recent?.endedAt) {
      const until = new Date(recent.endedAt.getTime() + DELETE_COOLDOWN_DAYS * 86_400_000);
      throw conflict('recent_orders', `เพิ่งมีออเดอร์จบไป ลบโปรไฟล์ได้หลังวันที่ ${until.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok' })} (รอ ${DELETE_COOLDOWN_DAYS} วันหลังออเดอร์ล่าสุด)`);
    }
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: me.id },
        data: {
          status: 'deleted',
          deletedAt: new Date(),
          nickname: 'ผู้ใช้ที่ลบแล้ว',
          email: null,
          emailVerifiedAt: null,
          googleSubject: null,
          lineSubject: null,
          passwordHash: null,
          avatarUrl: null,
          lineId: null,
          promptpayId: null,
          // Keeps the real hash (not the phone) so a re-signup with this number is linked back.
          phoneHash: `deleted:${full.phoneHash && !full.phoneHash.startsWith('deleted:') ? `${full.phoneHash}:` : ''}${randomUUID()}`,
        },
      });
      await tx.shop.updateMany({ where: { ownerId: me.id }, data: { status: 'paused' } });
      await tx.listing.updateMany({ where: { sellerId: me.id, status: 'active' }, data: { status: 'closed' } });
      await tx.session.updateMany({ where: { userId: me.id, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(tx, { condoId: me.condoId, actorId: me.id, action: 'user.delete_profile', targetType: 'user', targetId: me.id, before: deletedSnapshot(full), ip: req.ip });
    });
    reply.status(204);
  });
};
