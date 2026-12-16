import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { HttpError, unauthorized } from './errors.js';

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

// Keep failures to fetch Google's public keys separate from invalid credentials.
const resolveGoogleKey: JWTVerifyGetKey = async (...args) => {
  try {
    return await googleKeys(...args);
  } catch (err) {
    if (err instanceof errors.JWKSNoMatchingKey) throw err;
    throw new HttpError(503, 'google_verification_unavailable', 'ระบบยืนยันตัวตน Google ติดต่อไม่ได้ชั่วคราว กรุณาลองใหม่');
  }
};

export async function verifyGoogleCredential(credential: string, clientId: string) {
  try {
    const { payload } = await jwtVerify(credential, resolveGoogleKey, {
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
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw unauthorized('ยืนยันบัญชี Google ไม่สำเร็จ กรุณาลองใหม่หรือใช้ OTP ทางอีเมล');
  }
}
