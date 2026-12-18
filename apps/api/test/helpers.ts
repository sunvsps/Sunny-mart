import { buildApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { loadEnv } from '../src/env.js';
import { MemoryStorage } from '../src/lib/storage.js';
import type { PushSender } from '../src/lib/push.js';
import type { EmailSender, SmsSender } from '../src/lib/sms.js';

export async function setupApp(opts: { push?: PushSender; sms?: SmsSender; mail?: EmailSender } = {}) {
  const env = loadEnv({
    ...process.env,
    ...(process.env.TEST_DATABASE_URL ? { DATABASE_URL: process.env.TEST_DATABASE_URL } : {}),
  });
  const db = createPrisma(env.DATABASE_URL);
  await db.$executeRawUnsafe(
    'TRUNCATE users, otp_challenges, sessions, condos, shops, orders, listings, reports RESTART IDENTITY CASCADE',
  );
  await db.condo.create({ data: { id: env.DEFAULT_CONDO_ID, name: 'Test Condo' } });
  const storage = new MemoryStorage();
  const app = await buildApp({ env, db, storage, push: opts.push, sms: opts.sms, mail: opts.mail, logger: false });
  return { app, db, env, storage };
}

export async function otpLogin(app: Awaited<ReturnType<typeof setupApp>>['app'], phone: string) {
  const req = await app.inject({ method: 'POST', url: '/auth/otp/request', payload: { phone } });
  const { devCode } = req.json();
  return app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone, code: devCode } });
}

type App = Awaited<ReturnType<typeof setupApp>>['app'];

/** Registers a resident and returns an inject helper bound to their token. */
export async function resident(app: App, phone: string, nickname: string, room = 'A-101') {
  const verify = await otpLogin(app, phone);
  const reg = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { signupToken: verify.json().signupToken, nickname, room, building: 'A', pdpaConsent: true },
  });
  const { accessToken, me } = reg.json();
  const auth = { authorization: `Bearer ${accessToken}` };
  const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
    app.inject({ method, url, headers: auth, ...(payload ? { payload } : {}) });
  const upload = (url: string, fields: Record<string, string> = {}) => {
    const boundary = '----sunnytest';
    const parts = Object.entries(fields).map(([k, v]) => `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`);
    const body = Buffer.concat([
      Buffer.from(parts.join('')),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="p.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    return app.inject({ method: 'POST', url, headers: { ...auth, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload: body });
  };
  return { me, call, upload, auth };
}
