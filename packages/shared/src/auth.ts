import { z } from 'zod';
import { BUILDINGS, USER_ROLES, USER_STATUSES } from './enums.js';
import { normalizeThaiPhone } from './phone.js';

export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_RESEND_SECONDS = 60;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_SPECIALS = '@$!%*#?&';

/** Rules a new password must meet, in the order the sign-up form lists them. */
export const PASSWORD_RULES: { th: string; en: string; ok: (pw: string) => boolean }[] = [
  { th: `ยาวไม่ต่ำกว่า ${PASSWORD_MIN_LENGTH} ตัวอักษร`, en: `At least ${PASSWORD_MIN_LENGTH} characters`, ok: (pw) => pw.length >= PASSWORD_MIN_LENGTH },
  { th: 'มีตัวอักษร A–Z, a–z และตัวเลข 0–9', en: 'Letters A–Z, a–z and a number 0–9', ok: (pw) => /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[0-9]/.test(pw) },
  { th: `อักขระพิเศษ เช่น ${PASSWORD_SPECIALS}`, en: `A symbol such as ${PASSWORD_SPECIALS}`, ok: (pw) => /[^A-Za-z0-9]/.test(pw) },
];

/** True when a new password meets every rule and fits the length cap. */
export const strongPassword = (pw: string) => pw.length <= PASSWORD_MAX_LENGTH && PASSWORD_RULES.every((r) => r.ok(pw));

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizeThaiPhone(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'เบอร์มือถือไม่ถูกต้อง' });
      return z.NEVER;
    }
    return n;
  });

export const otpRequestBody = z.object({ phone: phoneSchema });
export type OtpRequestBody = z.input<typeof otpRequestBody>;

export const otpRequestResponse = z.object({
  expiresInSeconds: z.number(),
  resendInSeconds: z.number(),
  /** Only present when SMS_PROVIDER=console (local dev or explicit QA). */
  devCode: z.string().optional(),
});
export type OtpRequestResponse = z.infer<typeof otpRequestResponse>;

export const otpVerifyBody = z.object({
  phone: phoneSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'รหัส OTP ต้องเป็นตัวเลข 6 หลัก'),
});
export type OtpVerifyBody = z.input<typeof otpVerifyBody>;

export const otpCode = z.string().trim().regex(/^\d{6}$/, 'รหัส OTP ต้องเป็นตัวเลข 6 หลัก');

export const emailSchema = z.string().trim().toLowerCase().email('อีเมลไม่ถูกต้อง').max(120);
export const emailOtpRequestBody = z.object({ email: emailSchema });
export const emailOtpVerifyBody = z.object({ email: emailSchema, code: otpCode });
export type EmailOtpVerifyBody = z.input<typeof emailOtpVerifyBody>;

/** Deleting the profile needs the word ลบ (or DELETE) typed in, like the prototype. */
export const deleteMeBody = z.object({
  confirm: z.string().trim().refine((v) => v === 'ลบ' || v.toUpperCase() === 'DELETE', 'พิมพ์คำว่า ลบ เพื่อยืนยัน'),
});

export const registerBody = z.object({
  signupToken: z.string().min(1),
  nickname: z.string().trim().min(1, 'กรุณาใส่ชื่อเล่น').max(30),
  room: z.string().trim().min(1, 'กรุณาใส่เลขห้อง').max(12),
  building: z.enum(BUILDINGS),
  pdpaConsent: z.literal(true, { message: 'กรุณายินยอมนโยบายความเป็นส่วนตัว' }),
});
export type RegisterBody = z.input<typeof registerBody>;

export const refreshBody = z.object({ refreshToken: z.string().min(1) });

export const meSchema = z.object({
  id: z.string(),
  condoId: z.string(),
  condoName: z.string(),
  nickname: z.string(),
  room: z.string(),
  building: z.enum(BUILDINGS),
  role: z.enum(USER_ROLES),
  status: z.enum(USER_STATUSES),
  phoneMasked: z.string(),
  /** True once the resident has confirmed a mobile number by SMS OTP. Needed to sell, open a shop or order food. */
  phoneVerified: z.boolean(),
  /** True when this resident must verify a phone before selling, opening a shop or ordering food. */
  mustVerifyPhone: z.boolean(),
  /** Verified email, or null when the resident never added one. */
  email: z.string().nullable(),
  /** Whether a code can be sent by SMS / email right now. Optional so older API builds still parse. */
  otpChannels: z.object({ sms: z.boolean(), email: z.boolean() }).optional(),
  avatarUrl: z.string().nullable(),
});
export type Me = z.infer<typeof meSchema>;

export const tokenPair = z.object({
  accessToken: z.string(),
  accessExpiresInSeconds: z.number(),
  refreshToken: z.string(),
});
export type TokenPair = z.infer<typeof tokenPair>;

/** /auth/otp/verify either logs an existing resident in, or asks for the signup profile. */
export type OtpVerifyResponse =
  | ({ status: 'logged_in'; me: Me } & TokenPair)
  | { status: 'needs_profile'; signupToken: string };

export type RegisterResponse = { me: Me } & TokenPair;

export type ApiError = { error: { code: string; message: string } };
