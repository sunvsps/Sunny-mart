import type { TokenPair } from '@sunnymart/shared';
import type { AppDeps } from '../app.js';
import type { User } from '../db.js';
import { randomToken, sha256 } from './crypto.js';
import { forbidden, unauthorized } from './errors.js';
import { ACCESS_TTL_SECONDS, REFRESH_TTL_DAYS } from './tokens.js';

const refreshExpiry = () => new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

export type IssuedSession = TokenPair & { refreshToken: string };

export async function issueSession(deps: AppDeps, user: User, userAgent?: string): Promise<IssuedSession> {
  const refreshToken = randomToken();
  await deps.db.session.create({
    data: { userId: user.id, refreshTokenHash: sha256(refreshToken), userAgent: userAgent?.slice(0, 200), expiresAt: refreshExpiry() },
  });
  return { accessToken: await deps.tokens.signAccess(user.id, user.role), refreshToken, accessExpiresInSeconds: ACCESS_TTL_SECONDS };
}

/** Refresh tokens are single-use: each refresh revokes the old one and issues a new pair. */
export async function rotateSession(deps: AppDeps, refreshToken: string): Promise<IssuedSession> {
  const session = await deps.db.session.findUnique({
    where: { refreshTokenHash: sha256(refreshToken) },
    include: { user: true },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date()) throw unauthorized();
  if (session.user.status === 'suspended') throw forbidden('suspended', 'บัญชีนี้ถูกพักการใช้งาน ติดต่อแอดมินคอนโด');
  if (session.user.status === 'deleted') throw unauthorized();

  const revoked = await deps.db.session.updateMany({
    where: { id: session.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (revoked.count !== 1) throw unauthorized();
  return issueSession(deps, session.user, session.userAgent ?? undefined);
}

export async function revokeSession(deps: AppDeps, refreshToken: string) {
  await deps.db.session.updateMany({
    where: { refreshTokenHash: sha256(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
