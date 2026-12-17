import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { strongPassword } from '@sunnymart/shared';
const options = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const derive = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, salt, 64, options, (error, hash) => error ? reject(error) : resolve(hash));
});
/** New passwords only: login still accepts older, shorter passwords. */
export const validPassword = (password: string) => strongPassword(password);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt);
  return `scrypt-v1:${salt}:${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string | null) {
  const parts = stored?.split(':');
  const valid = parts?.length === 3 && parts[0] === 'scrypt-v1' && /^[a-f0-9]{32}$/.test(parts[1]!) && /^[a-f0-9]{128}$/.test(parts[2]!);
  const salt = valid ? parts![1]! : '00000000000000000000000000000000';
  const expected = Buffer.from(valid ? parts![2]! : '00'.repeat(64), 'hex');
  const actual = await derive(password, salt);
  return !!valid && timingSafeEqual(actual, expected);
}
