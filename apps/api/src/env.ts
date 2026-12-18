import { validateAdminEnv } from './lib/admin-accounts.js';
import 'dotenv/config';
import { z } from 'zod';

const key32 = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64-encoded');
const optionalSetting = <T extends z.ZodType>(schema: T) => z.preprocess((value) => value === '' ? undefined : value, schema.optional());

// Match the legacy seed identifier mapped by the UUID migration.
export const defaultCondoId = z.preprocess(
  (value) => value === 'life-sathorn-sierra' ? undefined : value,
  z.string().uuid().default('00000000-0000-4000-8000-000000000001'),
);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  JWT_SECRET: z.string().min(32),
  DATA_ENCRYPTION_KEY: key32,
  PHONE_HASH_KEY: key32,
  GOOGLE_CLIENT_ID: optionalSetting(z.string().min(1)),
  LINE_CHANNEL_ID: optionalSetting(z.string().min(1)),
  LINE_CHANNEL_SECRET: optionalSetting(z.string().min(1)),
  LINE_REDIRECT_URI: optionalSetting(z.string().url()),
  BREVO_API_KEY: optionalSetting(z.string().min(1)),
  BREVO_SENDER_EMAIL: optionalSetting(z.string().email()),
  BREVO_SENDER_NAME: z.string().default('ตลาดลูกบ้าน'),
  SMS_PROVIDER: z.enum(['console', 'disabled', 'thsms']).default('console'),
  // Selling, opening a shop and ordering food need a phone verified by SMS OTP (skipped while SMS_PROVIDER=disabled).
  REQUIRE_PHONE_OTP: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  // thsms.org API key (X-API-Key). THSMS_API_TOKEN is the old name, still read as a fallback.
  THSMS_API_KEY: optionalSetting(z.string().min(1)),
  THSMS_API_TOKEN: optionalSetting(z.string().min(1)),
  THSMS_SENDER: optionalSetting(z.string().min(1).max(11)),
  THSMS_API_URL: optionalSetting(z.string().url()),
  THSMS_MESSAGE_TYPE: optionalSetting(z.string().min(1)),
  ENABLE_LEGACY_PHONE_LOGIN: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  // Explicit opt-in for QA only. Keeps production cookie/CORS behavior while
  // allowing the console sender to return a test OTP before a real SMS gateway exists.
  QA_ALLOW_CONSOLE_SMS: z.string().default('false').transform((value) => value === 'true'),
  DEFAULT_CONDO_ID: defaultCondoId,
  // Optional admin-only credential pair. This identity is env-backed and has no User row.
  ADMIN_USERNAME: optionalSetting(z.string().trim().min(1).max(100)),
  ADMIN_PASSWORD: optionalSetting(z.string().min(12)),
  // Optional authenticator-app secret (base32) for the main admin login: adds a 6-digit code step.
  ADMIN_TOTP_SECRET: optionalSetting(z.string().trim().min(16)),
  // Optional extra admin logins, one per person (see src/lib/admin-accounts.ts).
  ADMIN_ACCOUNTS: optionalSetting(z.string()),
  UPLOAD_DIR: z.string().default('./uploads-dev'),
  STORAGE_PROVIDER: z.enum(['auto', 'local', 'r2']).default('auto'),
  R2_ACCOUNT_ID: optionalSetting(z.string()),
  R2_BUCKET_NAME: optionalSetting(z.string()),
  R2_ENDPOINT: optionalSetting(z.string().url()),
  R2_ACCESS_KEY_ID: optionalSetting(z.string()),
  R2_SECRET_ACCESS_KEY: optionalSetting(z.string()),
  // Web Push (VAPID). Generate once with `npx web-push generate-vapid-keys`. Unset = push turned off.
  VAPID_PUBLIC_KEY: optionalSetting(z.string().min(20)),
  VAPID_PRIVATE_KEY: optionalSetting(z.string().min(20)),
  VAPID_SUBJECT: optionalSetting(z.string().regex(/^(mailto:|https:\/\/)/, 'must start with mailto: or https://')),
  RUN_JOBS: z.enum(['true', 'false']).default('true'),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${issues}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.SMS_PROVIDER === 'console' && !parsed.data.QA_ALLOW_CONSOLE_SMS) {
    throw new Error('SMS_PROVIDER=console is not allowed in production unless QA_ALLOW_CONSOLE_SMS=true');
  }
  parsed.data.THSMS_API_KEY ??= parsed.data.THSMS_API_TOKEN;
  if (parsed.data.SMS_PROVIDER === 'thsms' && (!parsed.data.THSMS_API_KEY || !parsed.data.THSMS_SENDER)) {
    throw new Error('SMS_PROVIDER=thsms requires THSMS_API_KEY and THSMS_SENDER');
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.WEB_ORIGIN.split(',').some((origin) => !origin.trim().startsWith('https://'))) {
    throw new Error('WEB_ORIGIN must contain only https:// origins in production');
  }
  if (!!parsed.data.ADMIN_USERNAME !== !!parsed.data.ADMIN_PASSWORD) throw new Error('ADMIN_USERNAME and ADMIN_PASSWORD must both be set');
  validateAdminEnv(parsed.data);
  const r2 = [parsed.data.R2_BUCKET_NAME, parsed.data.R2_ENDPOINT, parsed.data.R2_ACCESS_KEY_ID, parsed.data.R2_SECRET_ACCESS_KEY];
  const line = [parsed.data.LINE_CHANNEL_ID, parsed.data.LINE_CHANNEL_SECRET, parsed.data.LINE_REDIRECT_URI];
  if (line.some(Boolean) && line.some((value) => !value)) throw new Error('LINE Login requires channel ID, secret and redirect URI');
  if (!!parsed.data.BREVO_API_KEY !== !!parsed.data.BREVO_SENDER_EMAIL) throw new Error('Brevo requires both BREVO_API_KEY and BREVO_SENDER_EMAIL');
  const vapid = [parsed.data.VAPID_PUBLIC_KEY, parsed.data.VAPID_PRIVATE_KEY, parsed.data.VAPID_SUBJECT];
  if (vapid.some(Boolean) && vapid.some((value) => !value)) throw new Error('Web Push requires VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT');
  if (parsed.data.STORAGE_PROVIDER !== 'local' && r2.some(Boolean) && r2.some((value) => !value)) throw new Error('R2 configuration must include all R2_* variables');
  if (parsed.data.STORAGE_PROVIDER === 'r2' && r2.some((value) => !value)) throw new Error('STORAGE_PROVIDER=r2 requires all R2 storage variables');
  return parsed.data;
}
