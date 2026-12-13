import { OTP_LENGTH, OTP_RESEND_SECONDS, OTP_TTL_SECONDS } from '@sunnymart/shared';
import type { Db } from '../db.js';
import { hmac, randomOtp, safeEqual } from './crypto.js';
import { badRequest, tooMany } from './errors.js';

const MAX_ATTEMPTS = 5;
const MAX_OTP_PER_HOUR = 5;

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

    /** Checks and consumes the latest code for `key`; throws a Thai error otherwise. */
    async consume(key: string, code: string): Promise<void> {
      const challenge = await db.otpChallenge.findFirst({ where: { phoneHash: key, consumedAt: null }, orderBy: { createdAt: 'desc' } });
      if (!challenge || challenge.expiresAt < new Date()) throw badRequest('otp_expired', 'รหัสหมดอายุแล้ว กดส่งรหัสอีกครั้ง');
      if (challenge.attempts >= MAX_ATTEMPTS) throw badRequest('otp_locked', 'ใส่รหัสผิดหลายครั้ง กดส่งรหัสอีกครั้ง');
      if (!safeEqual(challenge.codeHash, codeHash(key, code))) {
        await db.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
        throw badRequest('otp_wrong', 'รหัสไม่ถูกต้อง');
      }
      // Consume atomically so a code can only be used once.
      const consumed = await db.otpChallenge.updateMany({ where: { id: challenge.id, consumedAt: null }, data: { consumedAt: new Date() } });
      if (consumed.count !== 1) throw badRequest('otp_expired', 'รหัสหมดอายุแล้ว กดส่งรหัสอีกครั้ง');
    },
  };
}
