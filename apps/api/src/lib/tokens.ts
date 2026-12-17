import { SignJWT, jwtVerify } from 'jose';

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_DAYS = 60;
export const SIGNUP_TTL_SECONDS = 15 * 60;

export class TokenService {
  private readonly key: Uint8Array;
  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  signAccess(userId: string, role: string) {
    return new SignJWT({ role, typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TTL_SECONDS}s`)
      .sign(this.key);
  }

  async verifyAccess(token: string): Promise<{ userId: string }> {
    const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
    if (payload.typ !== 'access' || !payload.sub) throw new Error('not an access token');
    return { userId: payload.sub };
  }

  signAdminAccess(username: string) {
    return new SignJWT({ typ: 'admin_access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(username)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(this.key);
  }

  async verifyAdminAccess(token: string): Promise<{ username: string }> {
    const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
    if (payload.typ !== 'admin_access' || typeof payload.sub !== 'string') throw new Error('not an admin access token');
    return { username: payload.sub };
  }

  /** Proof that a phone passed OTP, used to finish signup. Holds only encrypted/hashed phone. */
  signSignup(phoneHash: string, phoneEnc: string, phoneLast4: string) {
    return new SignJWT({ typ: 'signup', ph: phoneHash, pe: phoneEnc, l4: phoneLast4 })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(`${SIGNUP_TTL_SECONDS}s`)
      .sign(this.key);
  }

  async verifySignup(token: string) {
    const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
    if (payload.typ !== 'signup') throw new Error('not a signup token');
    return { phoneHash: String(payload.ph), phoneEnc: String(payload.pe), phoneLast4: String(payload.l4) };
  }

  signEmailSignup(email: string, googleSubject?: string) {
    return new SignJWT({ typ: 'email_signup', email, googleSubject })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(`${SIGNUP_TTL_SECONDS}s`)
      .sign(this.key);
  }

  async verifyEmailSignup(token: string) {
    const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
    if (payload.typ !== 'email_signup' || typeof payload.email !== 'string') throw new Error('not an email signup token');
    return { email: payload.email, googleSubject: typeof payload.googleSubject === 'string' ? payload.googleSubject : undefined };
  }

  signLineData(kind: 'line_state' | 'line_pending' | 'line_signup', data: Record<string, string>) {
    return new SignJWT({ ...data, typ: kind }).setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt().setExpirationTime('5m').sign(this.key);
  }

  async verifyLineData(token: string, kind: 'line_state' | 'line_pending' | 'line_signup') {
    const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
    if (payload.typ !== kind) throw new Error('invalid LINE token');
    return payload;
  }
}
