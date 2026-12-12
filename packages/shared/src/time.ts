/** All business rules run on Bangkok time (UTC+7, no DST). */
const OFFSET_MS = 7 * 60 * 60 * 1000;

export function bangkokParts(d: Date = new Date()) {
  const t = new Date(d.getTime() + OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), day: t.getUTCDate(), hh: t.getUTCHours(), mm: t.getUTCMinutes() };
}

/** Start of today in Bangkok, as a real Date. */
export function bangkokStartOfDay(d: Date = new Date()): Date {
  const p = bangkokParts(d);
  return new Date(Date.UTC(p.y, p.m, p.day) - OFFSET_MS);
}

/** "08:30" style minutes-of-day in Bangkok. */
export function bangkokHHMM(d: Date = new Date()) {
  const p = bangkokParts(d);
  return `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`;
}

export type ShopHours = { open: string; close: string } | null;

/** Null hours = open whenever the shop says so. Supports overnight ranges (22:00–02:00). */
export function withinHours(hours: ShopHours, d: Date = new Date()) {
  if (!hours) return true;
  const now = bangkokHHMM(d);
  return hours.open <= hours.close ? now >= hours.open && now < hours.close : now >= hours.open || now < hours.close;
}

export function formatThaiTime(iso: string | Date) {
  return new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
}

export function formatThaiDateTime(iso: string | Date) {
  return new Date(iso).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
}
