/**
 * Banned: medicine, alcohol, pets (decision #5). These words trigger a "please confirm" warning
 * on the Add Menu / listing form. They don't block on their own, because many are innocent
 * (e.g. "ยำ" vs "ยา", "หมูแมว" is not a cat); a human confirms, and others can report.
 */
const SUSPICIOUS: Record<'medicine' | 'alcohol' | 'pets', string[]> = {
  medicine: ['ยาแก้', 'ยาลด', 'ยาฆ่า', 'ยาคุม', 'ยานอนหลับ', 'พาราเซตามอล', 'ยาแผนโบราณ', 'ยาสมุนไพร', 'วิตามิน', 'อาหารเสริม', 'medicine', 'pill'],
  alcohol: ['เบียร์', 'เหล้า', 'ไวน์', 'วิสกี้', 'สาโท', 'โซจู', 'สุรา', 'ค็อกเทล', 'beer', 'wine', 'whisky', 'whiskey', 'vodka', 'gin', 'soju', 'sake'],
  pets: ['ลูกแมว', 'ลูกหมา', 'ลูกสุนัข', 'แมวขาย', 'หมาขาย', 'กระต่าย', 'หนูแฮมสเตอร์', 'แฮมสเตอร์', 'ปลาสวยงาม', 'นกแก้ว', 'puppy', 'kitten'],
};

export const BANNED_LABELS = { medicine: 'ยา', alcohol: 'แอลกอฮอล์', pets: 'สัตว์เลี้ยง' } as const;

export function findBannedWords(...texts: (string | null | undefined)[]) {
  const hay = texts.filter(Boolean).join(' ').toLowerCase();
  const hits: { category: keyof typeof SUSPICIOUS; word: string }[] = [];
  for (const [category, words] of Object.entries(SUSPICIOUS) as [keyof typeof SUSPICIOUS, string[]][]) {
    for (const w of words) {
      // Short ascii words must match as whole words ("gin" shouldn't hit "ginger").
      const re = /^[a-z]+$/.test(w) ? new RegExp(`\\b${w}\\b`) : null;
      if (re ? re.test(hay) : w.length > 1 && hay.includes(w)) hits.push({ category, word: w });
    }
  }
  return hits;
}

export const BANNED_RULE_TEXT = 'ห้ามขาย ยา แอลกอฮอล์ และสัตว์เลี้ยง';
