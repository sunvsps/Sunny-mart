import { expect, it } from 'vitest';
import { normalizeThaiPhone } from './phone.js';
import { normalizePromptPayId } from './promptpay.js';
import { bangkokStartOfDay, withinHours } from './time.js';
import { toSatang } from './money.js';

it('normalizes mobile representations identically and idempotently', () => {
  for (const prefix of ['6', '8', '9']) {
    for (let suffix = 0; suffix < 10000; suffix += 13) {
      const national = prefix + suffix.toString().padStart(8, '0');
      const canonical = '+66' + national;
      for (const input of ['0' + national, canonical, '66' + national]) {
        expect(normalizeThaiPhone(input)).toBe(canonical);
        expect(normalizeThaiPhone(normalizeThaiPhone(input)!)).toBe(canonical);
        expect(normalizePromptPayId(input)).toBe('0' + national);
      }
    }
  }
});

it('retains integer satang through baht conversion across supported sample values', () => {
  for (let satang = 0; satang <= 10000000; satang += 997) {
    expect(toSatang(satang / 100)).toBe(satang);
  }
});

it('places every sampled instant inside its Bangkok calendar day', () => {
  for (let hour = 0; hour < 24 * 366; hour++) {
    const date = new Date(Date.UTC(2024, 0, 1, hour));
    const start = bangkokStartOfDay(date);
    expect(date.getTime() - start.getTime()).toBeGreaterThanOrEqual(0);
    expect(date.getTime() - start.getTime()).toBeLessThan(86400000);
    expect(bangkokStartOfDay(start).getTime()).toBe(start.getTime());
  }
});

it('matches a modular interval model for all hour boundaries and minutes', () => {
  for (let open = 0; open < 24; open++) {
    for (let close = 0; close < 24; close++) {
      const hours = { open: String(open).padStart(2, '0') + ':00', close: String(close).padStart(2, '0') + ':00' };
      const duration = (close * 60 - open * 60 + 1440) % 1440;
      for (let minute = 0; minute < 1440; minute++) {
        const offset = (minute - open * 60 + 1440) % 1440;
        const date = new Date(Date.UTC(2024, 0, 1, -7, minute));
        expect(withinHours(hours, date)).toBe(offset < duration);
      }
    }
  }
});
