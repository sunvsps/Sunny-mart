import type { Verified } from '@sunnymart/shared';

/** The badge a resident earned: a phone OTP beats an email OTP; neither means no badge. */
export const verifiedBy = (u: { phoneHash: string | null; emailVerifiedAt: Date | null }): Verified =>
  u.phoneHash ? 'phone' : u.emailVerifiedAt ? 'email' : null;
