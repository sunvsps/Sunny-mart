import { BANNED_LABELS, findBannedWords } from '@sunnymart/shared';
import { conflict } from './errors.js';

/** Throws a 409 "please confirm" when text looks like a banned item and the seller hasn't confirmed. */
export function assertNotBanned(confirmed: boolean | undefined, ...texts: (string | null | undefined)[]) {
  if (confirmed) return [];
  const hits = findBannedWords(...texts);
  if (hits.length) {
    const cats = [...new Set(hits.map((h) => BANNED_LABELS[h.category]))].join(', ');
    throw conflict('banned_warning', `รายการนี้อาจเป็นของห้ามขาย (${cats}) ถ้าไม่ใช่ กดยืนยันอีกครั้ง`, {
      words: hits.map((h) => h.word),
    });
  }
  return hits;
}
