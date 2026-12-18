import { OTP_LENGTH, OTP_RESEND_SECONDS, OTP_TTL_SECONDS } from '@sunnymart/shared';
import type { Db } from '../db.js';
import { hmac, randomOtp, safeEqual } from './crypto.js';
import { badRequest, HttpError, tooMany } from './errors.js';

const MAX_ATTEMPTS = 5;
const MAX_OTP_PER_HOUR = 5;

export type OtpChannel = 'sms' | 'email';

const unavailable: Record<OtpChannel, string> = {
  sms: 'ระบบยังไม่เปิดส่ง SMS ตอนนี้ ลองใหม่ภายหลัง',
  email: 'ระบบยังไม่เปิดส่งอีเมลตอนนี้ ลองใหม่ภายหลัง',
};
const failed: Record<OtpChannel, string> = {
  sms: 'ส่ง SMS ไม่สำเร็จ ตรวจเบอร์แล้วลองใหม่อีกครั้ง',
  email: 'ส่งอีเมลไม่สำเร็จ ตรวจอีเมลแล้วลองใหม่อีกครั้ง',
};

/** What a code is for, so the log says which flow sent it. */
export type OtpPurpose = 'login' | 'change_phone' | 'change_email' | 'email_login' | 'password_reset';

type OtpLog = { info: (obj: object, msg: string) => void; warn: (obj: object, msg: string) => void };

/** "+66812345678" -> "xxx-xxx-5678", "sunny@example.com" -> "s***@example.com": enough to match a complaint, not enough to leak. */
export const maskTarget = (target: string) => {
  const at = target.indexOf('@');
  if (at > 0) return `${target[0]}***${target.slice(at)}`;
  return `xxx-xxx-${target.slice(-4)}`;
};

/** Thrown before a code is made when the channel has no sender configured. */
export const channelUnavailable = (channel: OtpChannel, purpose: OtpPurpose, target: string, log?: OtpLog) => {
  log?.warn({ otp: { channel, purpose, to: maskTarget(target), result: 'unavailable' } }, `OTP ${channel} not sent: no provider configured`);
  return new HttpError(503, `${channel}_unavailable`, unavailable[channel]);
};

/**
 * One-time codes for logging in, changing the phone and adding an email.
 * `key` is already a keyed hash of the target (phone or "email:<address>"),
 * so the table never holds the raw phone or email.
 */
export function otpService(db: Db, hashKey: string) {
  const codeHash = (key: string, code: string) => hmac(hashKey, `${key}:${code}`);

  return {
    /** Creates a challenge and returns the code for the caller to send. Enforces resend and hourly limits. */
    async issue(key: string): Promise<string> {
      const now = Date.now();
      const recent = await db.otpChallenge.findMany({
        where: { phoneHash: key, createdAt: { gte: new Date(now - 60 * 60 * 1000) } },
        orderBy: { createdAt: 'desc' },
      });
      const last = recent[0];
      if (last && now - last.createdAt.getTime() < OTP_RESEND_SECONDS * 1000) {
        const wait = Math.ceil((OTP_RESEND_SECONDS * 1000 - (now - last.createdAt.getTime())) / 1000);
        throw tooMany(`ขอรหัสใหม่ได้อีกครั้งใน ${wait} วินาที`);
      }
      if (recent.length >= MAX_OTP_PER_HOUR) throw tooMany('ขอรหัสบ่อยเกินไป ลองใหม่อีกครั้งในอีก 1 ชั่วโมง');
      const code = randomOtp(OTP_LENGTH);
      await db.otpChallenge.create({ data: { phoneHash: key, codeHash: codeHash(key, code), expiresAt: new Date(now + OTP_TTL_SECONDS * 1000) } });
      return code;
    },

    /**
     * Issues a code and delivers it. If delivery fails the code is deleted again, so a failed send
     * does not start the resend wait or count toward the hourly limit, and the caller gets a clear Thai message.
     */
    async send(
      key: string,
      opts: { channel: OtpChannel; purpose: OtpPurpose; target: string; deliver: (code: string) => Promise<void>; log?: OtpLog },
    ): Promise<string> {
      const { channel, purpose, target, deliver, log } = opts;
      const base = { channel, purpose, to: maskTarget(target) };
      let code: string;
      try {
        code = await this.issue(key);
      } catch (err) {
        // Resend wait or hourly limit: nothing was sent.
        log?.info({ otp: { ...base, result: 'limited' } }, `OTP ${channel} not sent: rate limited`);
        throw err;
      }
      const started = Date.now();
      try {
        await deliver(code);
      } catch (err) {
        await db.otpChallenge.deleteMany({ where: { phoneHash: key, codeHash: codeHash(key, code), consumedAt: null } });
        // The provider error has a status code but never the response body, which could echo the number.
        log?.warn({ otp: { ...base, result: 'failed', ms: Date.now() - started, error: err instanceof Error ? err.message : String(err) } }, `OTP ${channel} send FAILED`);
        throw new HttpError(502, `${channel}_send_failed`, failed[channel]);
      }
      log?.info({ otp: { ...base, result: 'sent', ms: Date.now() - started } }, `OTP ${channel} sent`);
      return code;
    },

    /** Checks and consumes the latest code for `key`; throws a Thai error otherwise. */
    async consume(key: string, code: string): Promise<void> {
      const challenge = await db.otpChallenge.findFirst({ where: { phoneHash: key, consumedAt: null }, orderBy: { createdAt: 'desc' } });
      if (!challenge || challenge.expiresAt < new Date()) throw badRequest('otp_expired', 'รหัสหมดอายุแล้ว กดส่งรหัสอีกครั้ง');
      // Count the attempt before comparing, and only while under the limit, so parallel guesses
      // cannot all read the same attempts value and slip past MAX_ATTEMPTS.
      const counted = await db.otpChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null, attempts: { lt: MAX_ATTEMPTS } },
        data: { attempts: { increment: 1 } },
      });
      if (counted.count !== 1) throw badRequest('otp_locked', 'ใส่รหัสผิดหลายครั้ง กดส่งรหัสอีกครั้ง');
      if (!safeEqual(challenge.codeHash, codeHash(key, code))) throw badRequest('otp_wrong', 'รหัสไม่ถูกต้อง');
      // Consume atomically so a code can only be used once.
      const consumed = await db.otpChallenge.updateMany({ where: { id: challenge.id, consumedAt: null }, data: { consumedAt: new Date() } });
      if (consumed.count !== 1) throw badRequest('otp_expired', 'รหัสหมดอายุแล้ว กดส่งรหัสอีกครั้ง');
    },
  };
}
