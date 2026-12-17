import { describe, expect, it } from 'vitest';
import { otpSmsText } from '../src/lib/sms.js';

describe('OTP SMS', () => {
  it('says what the code is for and fits in one Thai SMS', () => {
    const text = otpSmsText('482913');
    expect(text).toBe('รหัส OTP ยืนยันเบอร์ ตลาดลูกบ้าน: 482913 ใช้ได้ 5 นาที ห้ามบอกผู้อื่น');
    expect(text.length).toBeLessThanOrEqual(70);
  });
});
