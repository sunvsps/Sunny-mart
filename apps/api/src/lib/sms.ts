import type { FastifyBaseLogger } from 'fastify';

export interface SmsSender {
  /** Whether the code may be echoed back to the client (local dev or explicit QA only). */
  readonly exposesCode: boolean;
  /** False when nothing can be delivered (no provider configured). */
  readonly enabled: boolean;
  sendOtp(phoneE164: string, code: string): Promise<void>;
}

export class DisabledSms implements SmsSender {
  readonly exposesCode = false;
  readonly enabled = false;
  async sendOtp(): Promise<void> {
    throw new Error('SMS delivery is not configured');
  }
}

/** Test sender: never sends a real SMS. The code is returned as devCode. */
export class ConsoleSms implements SmsSender {
  readonly exposesCode = true;
  readonly enabled = true;
  constructor(private readonly log: FastifyBaseLogger) {}
  async sendOtp(_phone: string, code: string) {
    this.log.info({ otpDev: code }, 'dev OTP generated (not sent)');
  }
}

/** The OTP text. Thai SMS holds 70 characters; a longer one is billed as two. */
export const otpSmsText = (code: string) => `รหัส OTP ยืนยันเบอร์มือถือ ตลาดลูกบ้าน: ${code} ใช้ได้ภายใน 5 นาที`;

/** "+66812345678" -> "0812345678", the local form Thai SMS gateways expect. */
export const toThaiLocal = (e164: string) => (e164.startsWith('+66') ? `0${e164.slice(3)}` : e164);

/**
 * THSMS (thsms.org) delivery. Our own otpService still creates, limits and checks the code;
 * THSMS only carries the text. The API key stays on the server.
 * Request shape follows the thsms.org example: POST https://api.thsms.org/v1/sms/send with an
 * X-API-Key header and JSON { sender, recipients: [..], message, type }.
 */
export class ThsmsSms implements SmsSender {
  readonly exposesCode = false;
  readonly enabled = true;
  constructor(
    private readonly apiKey: string,
    private readonly sender: string,
    private readonly apiUrl = 'https://api.thsms.org/v1/sms/send',
    private readonly messageType = 'superfast',
  ) {}
  async sendOtp(phoneE164: string, code: string) {
    const response = await fetch(this.apiUrl, {
      method: 'POST',
      headers: { 'x-api-key': this.apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: this.sender,
        recipients: [toThaiLocal(phoneE164)],
        message: otpSmsText(code),
        type: this.messageType,
      }),
      signal: AbortSignal.timeout(10000),
    });
    // Never include the response body in the error: it can echo the phone number.
    if (!response.ok) throw new Error(`THSMS delivery failed (HTTP ${response.status})`);
    const data = (await response.json().catch(() => null)) as { success?: boolean } | null;
    if (data && data.success === false) throw new Error('THSMS delivery was rejected');
  }
}

export interface EmailSender {
  readonly exposesCode: boolean;
  /** False when nothing can be delivered (no provider configured). */
  readonly enabled: boolean;
  sendOtp(email: string, code: string): Promise<void>;
}

/** Test email sender: logs instead of sending, and lets the client show the code. */
export class ConsoleEmail implements EmailSender {
  readonly exposesCode = true;
  readonly enabled = true;
  constructor(private readonly log: FastifyBaseLogger) {}
  async sendOtp(_email: string, code: string) {
    this.log.info({ otpDev: code }, 'dev email OTP generated (not sent)');
  }
}

/** Transactional email delivery. The API key stays on the server. */
export class BrevoEmail implements EmailSender {
  readonly exposesCode = false;
  readonly enabled = true;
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
  readonly enabled = false;
  async sendOtp(): Promise<void> {
    throw new Error('Email delivery is not configured');
  }
}
