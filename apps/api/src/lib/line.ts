import { createHash, randomBytes } from 'node:crypto';

export class LineLoginError extends Error {
  constructor(readonly stage: 'token_exchange' | 'token_verification') {
    super(`LINE ${stage} failed`);
  }
}

export const newLineState = () => ({
  state: randomBytes(24).toString('hex'),
  nonce: randomBytes(24).toString('hex'),
  verifier: randomBytes(32).toString('base64url'),
});
export const challenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

export function lineAuthorizeUrl(config: { channelId: string; redirectUri: string }, data: ReturnType<typeof newLineState>) {
  const url = new URL('https://access.line.me/oauth2/v2.1/authorize');
  url.search = new URLSearchParams({
    response_type: 'code', client_id: config.channelId, redirect_uri: config.redirectUri,
    state: data.state, nonce: data.nonce, scope: 'openid profile',
    code_challenge: challenge(data.verifier), code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

export async function exchangeLineCode(config: { channelId: string; secret: string; redirectUri: string }, code: string, verifier: string, nonce: string) {
  let idToken: string;
  try {
    const response = await fetch('https://api.line.me/oauth2/v2.1/token', {
      method: 'POST', body: new URLSearchParams({
        grant_type: 'authorization_code', code, redirect_uri: config.redirectUri,
        client_id: config.channelId, client_secret: config.secret, code_verifier: verifier,
      }), signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error();
    const tokens = await response.json() as { id_token?: string };
    if (!tokens.id_token) throw new Error();
    idToken = tokens.id_token;
  } catch {
    throw new LineLoginError('token_exchange');
  }
  try {
    const response = await fetch('https://api.line.me/oauth2/v2.1/verify', {
      method: 'POST', body: new URLSearchParams({ id_token: idToken, client_id: config.channelId, nonce }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error();
    const identity = await response.json() as { sub?: string };
    if (!identity.sub || typeof identity.sub !== 'string') throw new Error();
    return identity.sub;
  } catch {
    throw new LineLoginError('token_verification');
  }
}
