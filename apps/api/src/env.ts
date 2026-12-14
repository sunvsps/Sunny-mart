import 'dotenv/config';
import { z } from 'zod';

const key32 = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64-encoded');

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
  SMS_PROVIDER: z.enum(['console']).default('console'),
  // Explicit opt-in for QA only. Keeps production cookie/CORS behavior while
  // allowing the console sender to return a test OTP before a real SMS gateway exists.
  QA_ALLOW_CONSOLE_SMS: z.string().default('false').transform((value) => value === 'true'),
  DEFAULT_CONDO_ID: defaultCondoId,
  UPLOAD_DIR: z.string().default('./uploads-dev'),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_BUCKET_NAME: z.string().optional(),
  R2_ENDPOINT: z.string().url().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  RUN_JOBS: z.enum(['true', 'false']).default('true'),
  R2_BUCKET_NAME: z.string().optional(),
  R2_ENDPOINT: z.string().url().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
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
  if (parsed.data.NODE_ENV === 'production' && parsed.data.WEB_ORIGIN.split(',').some((origin) => !origin.trim().startsWith('https://'))) {
    throw new Error('WEB_ORIGIN must contain only https:// origins in production');
  }
  const r2 = [parsed.data.R2_BUCKET_NAME, parsed.data.R2_ENDPOINT, parsed.data.R2_ACCESS_KEY_ID, parsed.data.R2_SECRET_ACCESS_KEY];
  if (r2.some(Boolean) && r2.some((value) => !value)) throw new Error('R2 configuration must include all R2_* variables');
  return parsed.data;
}
