/**
 * Make a resident an admin alert recipient: pnpm --filter @sunnymart/api make-admin 0812345678
 * They get new-report alerts in the app and a shortcut to /admin, which still needs an admin login.
 * There is no admin sign-up screen on purpose.
 */
import { normalizeThaiPhone } from '@sunnymart/shared';
import { createPrisma } from '../src/db.js';
import { loadEnv } from '../src/env.js';
import { audit } from '../src/lib/audit.js';
import { hmac } from '../src/lib/crypto.js';

const env = loadEnv();
const phone = normalizeThaiPhone(process.argv[2] ?? '');
if (!phone) {
  console.error('usage: make-admin <thai mobile>');
  process.exit(1);
}
const db = createPrisma(env.DATABASE_URL);
const user = await db.user.findUnique({ where: { phoneHash: hmac(env.PHONE_HASH_KEY, phone) } });
if (!user) {
  console.error('no resident with that phone — sign up in the app first');
  process.exit(1);
}
await db.user.update({ where: { id: user.id }, data: { role: 'admin' } });
await audit(db, { condoId: user.condoId, action: 'admin.grant', targetType: 'user', targetId: user.id, reason: 'make-admin script' });
console.log(`${user.nickname} (${user.room}) is now an admin`);
await db.$disconnect();
