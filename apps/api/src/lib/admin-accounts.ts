import { isTotpSecret } from './totp.js';

/**
 * Admin console logins. They are env-backed and have no User row, so a resident account can never
 * become an admin login by itself.
 *
 * - The main login: ADMIN_USERNAME + ADMIN_PASSWORD (+ optional ADMIN_TOTP_SECRET).
 * - One login per extra person: ADMIN_ACCOUNTS, entries separated by commas or new lines, each
 *   `username:scrypt-v1:<salt>:<hash>[:<totp secret>]`. Make an entry with
 *   `pnpm --filter @sunnymart/api admin-account <username>`; remove it to revoke that person at once.
 */
export type AdminAccount =
  | { username: string; kind: 'main'; password: string; totpSecret: string | null }
  | { username: string; kind: 'hashed'; passwordHash: string; totpSecret: string | null };

const USERNAME = /^[A-Za-z0-9._@+-]{1,100}$/;

export function parseAdminAccounts(raw: string | undefined): Extract<AdminAccount, { kind: 'hashed' }>[] {
  if (!raw?.trim()) return [];
  return raw.split(/[,\n]/).map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const parts = entry.split(':');
    const [username, scheme, salt, hash, totp] = parts;
    if (parts.length < 4 || parts.length > 5 || !username || !USERNAME.test(username) || scheme !== 'scrypt-v1'
      || !/^[a-f0-9]{32}$/.test(salt ?? '') || !/^[a-f0-9]{128}$/.test(hash ?? '')) {
      throw new Error(`ADMIN_ACCOUNTS entry for "${username ?? '?'}" is malformed: expected username:scrypt-v1:<salt>:<hash>[:<totp>]`);
    }
    if (totp && !isTotpSecret(totp)) throw new Error(`ADMIN_ACCOUNTS entry for "${username}" has an invalid TOTP secret`);
    return { username, kind: 'hashed' as const, passwordHash: `scrypt-v1:${salt}:${hash}`, totpSecret: totp || null };
  });
}

type AdminEnv = { ADMIN_USERNAME?: string; ADMIN_PASSWORD?: string; ADMIN_TOTP_SECRET?: string; ADMIN_ACCOUNTS?: string };

export function adminAccounts(env: AdminEnv): AdminAccount[] {
  const main: AdminAccount[] = env.ADMIN_USERNAME && env.ADMIN_PASSWORD
    ? [{ username: env.ADMIN_USERNAME, kind: 'main', password: env.ADMIN_PASSWORD, totpSecret: env.ADMIN_TOTP_SECRET ?? null }]
    : [];
  return [...main, ...parseAdminAccounts(env.ADMIN_ACCOUNTS)];
}

/** Checks the whole admin setup at start-up so a typo fails loudly instead of locking people out. */
export function validateAdminEnv(env: AdminEnv) {
  if (env.ADMIN_TOTP_SECRET && !isTotpSecret(env.ADMIN_TOTP_SECRET)) throw new Error('ADMIN_TOTP_SECRET must be a base32 secret');
  if (env.ADMIN_TOTP_SECRET && !env.ADMIN_USERNAME) throw new Error('ADMIN_TOTP_SECRET needs ADMIN_USERNAME and ADMIN_PASSWORD');
  const names = adminAccounts(env).map((a) => a.username);
  if (new Set(names).size !== names.length) throw new Error('Admin usernames must be unique across ADMIN_USERNAME and ADMIN_ACCOUNTS');
}
