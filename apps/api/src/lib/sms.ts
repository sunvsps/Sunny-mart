import type { FastifyBaseLogger } from 'fastify';

export interface SmsSender {
  /** Whether the code may be echoed back to the client (local dev or explicit QA only). */
  readonly exposesCode: boolean;
  sendOtp(phoneE164: string, code: string): Promise<void>;
}

export class DisabledSms implements SmsSender {
  readonly exposesCode = false;
  async sendOtp(): Promise<void> {
    throw new Error('SMS delivery is not configured');
  }
}

/** Test sender: never sends a real SMS. The code is returned as devCode. */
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

/** Test email sender: logs instead of sending, and lets the client show the code. */
export class ConsoleEmail implements EmailSender {
  readonly exposesCode = true;
  constructor(private readonly log: FastifyBaseLogger) {}
  async sendOtp(_email: string, code: string) {
    this.log.info({ otpDev: code }, 'dev email OTP generated (not sent)');
  }
}

/** Transactional email delivery. The API key stays on the server. */
export class BrevoEmail implements EmailSender {
  readonly exposesCode = false;
  constructor(private readonly apiKey: string, private readonly senderEmail: string, private readonly senderName: string) {}
  async sendOtp(email: string, code: string) {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': this.apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: this.senderEmail, name: this.senderName },
        to: [{ email }],
        subject: 'รหัสยืนยัน OTP ตลาดลูกบ้าน',
        textContent: `รหัส OTP ของคุณคือ ${code} ใช้ได้ 5 นาที หากไม่ได้ขอรหัส กรุณาเพิกเฉยต่ออีเมลนี้`,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Brevo email delivery failed (HTTP ${response.status})`);
  }
}

export class DisabledEmail implements EmailSender {
  readonly exposesCode = false;
  async sendOtp(): Promise<void> {
    throw new Error('Email delivery is not configured');
  }
}
