import { createRemoteJWKSet, jwtVerify } from 'jose';
import { unauthorized } from './errors.js';

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export async function verifyGoogleCredential(credential: string, clientId: string) {
  try {
    const { payload } = await jwtVerify(credential, googleKeys, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: clientId,
      algorithms: ['RS256'],
    });
    if (!payload.sub || typeof payload.email !== 'string' || payload.email_verified !== true) throw new Error('unverified identity');
    const email = payload.email.trim().toLowerCase();
    // Google is authoritative for Gmail and hosted-domain accounts. Other
    // addresses must use the app's email OTP to prove current ownership.
    if (!email.endsWith('@gmail.com') && typeof payload.hd !== 'string') throw new Error('email not authoritative');
    return { email, subject: payload.sub };
  } catch {
    throw unauthorized('ยืนยันบัญชี Google ไม่สำเร็จ กรุณาลองใหม่หรือใช้ OTP ทางอีเมล');
  }
}
