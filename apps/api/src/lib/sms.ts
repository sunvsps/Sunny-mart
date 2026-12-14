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

export interface EmailSender {
  readonly exposesCode: boolean;
  sendOtp(email: string, code: string): Promise<void>;
}

/** Dev-only email sender: logs instead of sending, and lets the client show the code. */
export class ConsoleEmail implements EmailSender {
  readonly exposesCode = true;
  constructor(private readonly log: FastifyBaseLogger) {}
  async sendOtp(_email: string, code: string) {
    this.log.info({ otpDev: code }, 'dev email OTP generated (not sent)');
  }
}

// TODO(PR: email provider): add a real email sender (e.g. SES) before launch.
