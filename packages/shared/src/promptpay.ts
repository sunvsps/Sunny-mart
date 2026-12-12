/**
 * PromptPay QR payload (EMVCo merchant-presented, Thai BOT spec).
 * The buyer's banking app reads it and pays the seller directly; SunnyMart never holds money.
 */
function tlv(tag: string, value: string) {
  return `${tag}${value.length.toString().padStart(2, '0')}${value}`;
}

export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Accepts a Thai mobile (0812345678), a 13-digit national/tax id, or a 15-digit e-wallet id. */
export function normalizePromptPayId(input: string): string | null {
  const d = input.replace(/\D/g, '');
  if (/^0[689]\d{8}$/.test(d)) return d;
  if (/^66[689]\d{8}$/.test(d)) return `0${d.slice(2)}`;
  if (/^\d{13}$/.test(d) || /^\d{15}$/.test(d)) return d;
  return null;
}

export function promptPayPayload(promptpayId: string, amountSatang?: number): string {
  const id = normalizePromptPayId(promptpayId);
  if (!id) throw new Error('invalid PromptPay id');
  const account =
    id.length === 10 ? tlv('01', `0066${id.slice(1)}`) : id.length === 13 ? tlv('02', id) : tlv('03', id);
  const parts = [
    tlv('00', '01'),
    tlv('01', amountSatang ? '12' : '11'),
    tlv('29', tlv('00', 'A000000677010111') + account),
    tlv('53', '764'),
    amountSatang ? tlv('54', (amountSatang / 100).toFixed(2)) : '',
    tlv('58', 'TH'),
  ].join('');
  const withCrcTag = `${parts}6304`;
  return withCrcTag + crc16(withCrcTag);
}
