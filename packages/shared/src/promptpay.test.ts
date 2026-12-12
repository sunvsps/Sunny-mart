import { expect, it } from 'vitest';
import { crc16, promptPayPayload } from './promptpay.js';
import { findBannedWords } from './banned.js';

it('computes CRC16-CCITT like the EMVCo reference', () => {
  expect(crc16('123456789')).toBe('29B1');
});

it('builds a PromptPay phone payload with amount', () => {
  const p = promptPayPayload('081-234-5678', 6500);
  expect(p).toContain('0016A000000677010111');
  expect(p).toContain('01130066812345678');
  expect(p).toContain('540565.00');
  expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
});

it('builds a national-id payload without amount', () => {
  const p = promptPayPayload('1234567890123');
  expect(p).toContain('02131234567890123');
  expect(p).toContain('010211');
});

it('flags suspicious banned words but not innocent ones', () => {
  expect(findBannedWords('เบียร์สิงห์เย็น ๆ').map((h) => h.category)).toContain('alcohol');
  expect(findBannedWords('ขายลูกแมว').map((h) => h.category)).toContain('pets');
  expect(findBannedWords('ข้าวผัดกะเพรา', 'ginger tea')).toEqual([]);
});
