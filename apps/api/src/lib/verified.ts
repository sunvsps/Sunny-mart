import type { Verified } from '@sunnymart/shared';
import type { User } from '../db.js';
import type { Env } from '../env.js';
import { forbidden } from './errors.js';

type PhoneOwner = Pick<User, 'phoneHash'>;

/**
 * A phone number only ever reaches a user row through an SMS OTP check
 * (phone login/signup or the phone change on หน้า "ฉัน"), so having one means it was verified.
 * Deleted accounts get a "deleted:[<old hash>:]<uuid>" placeholder that never counts.
 */
export function isPhoneVerified(user: PhoneOwner): boolean {
  return Boolean(user.phoneHash && !user.phoneHash.startsWith('deleted:'));
}

/**
 * Whether selling, opening a shop and ordering food wait for a verified phone.
 * Off when REQUIRE_PHONE_OTP=false, and off while SMS_PROVIDER=disabled:
 * nobody could receive a code then, so the gate would lock every resident out.
 */
export function phoneGateOn(env: Pick<Env, 'REQUIRE_PHONE_OTP' | 'SMS_PROVIDER'>): boolean {
  return env.REQUIRE_PHONE_OTP && env.SMS_PROVIDER !== 'disabled';
}

export function mustVerifyPhone(env: Pick<Env, 'REQUIRE_PHONE_OTP' | 'SMS_PROVIDER'>, user: PhoneOwner): boolean {
  return phoneGateOn(env) && !isPhoneVerified(user);
}

/**
 * Selling, opening a shop and ordering food (cooked before it is paid for) need a verified mobile number.
 * Buying a second-hand listing does not: the seller accepts each order first.
 */
export function requirePhoneVerified(env: Pick<Env, 'REQUIRE_PHONE_OTP' | 'SMS_PROVIDER'>, user: PhoneOwner): void {
  if (mustVerifyPhone(env, user)) throw forbidden('phone_unverified', 'ยืนยันเบอร์มือถือด้วย OTP ก่อนลงขาย เปิดร้าน หรือสั่งอาหาร');
}

/** The badge a resident earned: a phone OTP beats an email OTP; neither means no badge. */
export const verifiedBy = (u: { phoneHash: string | null; emailVerifiedAt: Date | null }): Verified =>
  isPhoneVerified(u) ? 'phone' : u.emailVerifiedAt ? 'email' : null;
