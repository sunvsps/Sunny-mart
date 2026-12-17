import type { User } from '../db.js';
import type { Env } from '../env.js';
import { forbidden } from './errors.js';

type PhoneOwner = Pick<User, 'phoneHash'>;

/**
 * A phone number only ever reaches a user row through an SMS OTP check
 * (phone login/signup or the phone change on หน้า "ฉัน"), so having one means it was verified.
 * Deleted accounts get a "deleted:<uuid>" placeholder that never counts.
 */
export function isPhoneVerified(user: PhoneOwner): boolean {
  return Boolean(user.phoneHash && !user.phoneHash.startsWith('deleted:'));
}

/**
 * Whether buying, selling and opening a shop wait for a verified phone.
 * Off when REQUIRE_PHONE_OTP=false, and off while SMS_PROVIDER=disabled:
 * nobody could receive a code then, so the gate would lock every resident out.
 */
export function phoneGateOn(env: Pick<Env, 'REQUIRE_PHONE_OTP' | 'SMS_PROVIDER'>): boolean {
  return env.REQUIRE_PHONE_OTP && env.SMS_PROVIDER !== 'disabled';
}

export function mustVerifyPhone(env: Pick<Env, 'REQUIRE_PHONE_OTP' | 'SMS_PROVIDER'>, user: PhoneOwner): boolean {
  return phoneGateOn(env) && !isPhoneVerified(user);
}

/** Buying, selling and opening a shop need a verified mobile number. */
export function requirePhoneVerified(env: Pick<Env, 'REQUIRE_PHONE_OTP' | 'SMS_PROVIDER'>, user: PhoneOwner): void {
  if (mustVerifyPhone(env, user)) throw forbidden('phone_unverified', 'ยืนยันเบอร์มือถือด้วย OTP ก่อนซื้อขายหรือเปิดร้าน');
}
