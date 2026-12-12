import type { FastifyBaseLogger } from 'fastify';

export interface SmsSender {
  /** Whether the code may be echoed back to the client (local dev only). */
  readonly exposesCode: boolean;
  sendOtp(phoneE164: string, code: string): Promise<void>;
}

/** Dev-only sender: never sends a real SMS. The code is returned to the client as devCode. */
export class ConsoleSms implements SmsSender {
  readonly exposesCode = true;
  constructor(private readonly log: FastifyBaseLogger) {}
  async sendOtp(_phone: string, code: string) {
    this.log.info({ otpDev: code }, 'dev OTP generated (not sent)');
  }
}

// TODO(PR: SMS provider): add a real Thai SMS gateway sender once the provider is chosen.
