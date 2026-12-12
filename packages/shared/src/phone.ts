/**
 * Thai mobile numbers: accept "0812345678", "081-234-5678", "+66812345678", "66812345678".
 * Returns E.164 ("+66812345678") or null when the number is not a Thai mobile.
 */
export function normalizeThaiPhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, '');
  let national: string;
  if (digits.startsWith('+66')) national = digits.slice(3);
  else if (digits.startsWith('66') && digits.length === 11) national = digits.slice(2);
  else if (digits.startsWith('0')) national = digits.slice(1);
  else return null;
  // Thai mobiles: 9 national digits starting with 6, 8 or 9.
  if (!/^[689]\d{8}$/.test(national)) return null;
  return `+66${national}`;
}

/** "+66812345678" -> "081-xxx-5678" for display. Never log full numbers. */
export function maskPhone(e164OrLast4: string): string {
  const last4 = e164OrLast4.slice(-4);
  const prefix = e164OrLast4.startsWith('+66') ? `0${e164OrLast4.slice(3, 5)}` : '0xx';
  return `${prefix}-xxx-${last4}`;
}
