import { buildApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { loadEnv } from '../src/env.js';

export async function setupApp() {
  const env = loadEnv();
  const db = createPrisma(env.DATABASE_URL);
  await db.$executeRawUnsafe(
    'TRUNCATE users, otp_challenges, sessions, condos RESTART IDENTITY CASCADE',
  );
  await db.condo.create({ data: { id: env.DEFAULT_CONDO_ID, name: 'Test Condo' } });
  const app = await buildApp({ env, db, logger: false });
  return { app, db, env };
}

export async function otpLogin(app: Awaited<ReturnType<typeof setupApp>>['app'], phone: string) {
  const req = await app.inject({ method: 'POST', url: '/auth/otp/request', payload: { phone } });
  const { devCode } = req.json();
  return app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone, code: devCode } });
}
