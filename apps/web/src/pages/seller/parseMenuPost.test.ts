import { expect, it } from 'vitest';
import { parseMenuPost } from './Menu';

it('pulls menu names and prices out of an OpenChat post', () => {
  const post = `เมนูวันนี้ค่ะ 🍛
1. กะเพราหมูสับ 60
2. ข้าวผัดปู 80 บาท
- ต้มยำกุ้ง 120.-
สั่งได้ถึง 10 โมงนะคะ
ชาเย็น ฿35`;
  expect(parseMenuPost(post)).toEqual([
    { name: 'กะเพราหมูสับ', priceSatang: 6000 },
    { name: 'ข้าวผัดปู', priceSatang: 8000 },
    { name: 'ต้มยำกุ้ง', priceSatang: 12000 },
    { name: 'ชาเย็น', priceSatang: 3500 },
  ]);
});
