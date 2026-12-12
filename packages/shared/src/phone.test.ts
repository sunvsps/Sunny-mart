import { describe, expect, it } from 'vitest';
import { maskPhone, normalizeThaiPhone } from './phone.js';

describe('normalizeThaiPhone', () => {
  it.each([
    ['0812345678', '+66812345678'],
    ['081-234-5678', '+66812345678'],
    ['+66 81 234 5678', '+66812345678'],
    ['66912345678', '+66912345678'],
    ['0612345678', '+66612345678'],
  ])('%s -> %s', (input, out) => expect(normalizeThaiPhone(input)).toBe(out));

  it.each(['021234567', '12345', '08123456789', 'abc', '+6621234567'])('rejects %s', (input) =>
    expect(normalizeThaiPhone(input)).toBeNull(),
  );
});

it('masks phone numbers', () => {
  expect(maskPhone('+66812345678')).toBe('081-xxx-5678');
});
