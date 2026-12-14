import { createPrisma } from '../src/db.js';
import { loadEnv } from '../src/env.js';
import { FieldCipher, hmac } from '../src/lib/crypto.js';

const env = loadEnv();
const url = new URL(env.DATABASE_URL);
if (env.NODE_ENV !== 'development' || url.hostname !== 'localhost' || url.pathname !== '/sunnymart') {
  throw new Error('Local development database required');
}
const db = createPrisma(env.DATABASE_URL);
const cipher = new FieldCipher(env.DATA_ENCRYPTION_KEY);
const id = (n: number) => 'dec0f00d-2026-4000-8000-' + String(n).padStart(12, '0');
function photo(key: string) {
  const image = ['chair', 'lamp'].includes(key) ? 'plant' : key;
  return '/demo-images/' + image + '.jpg';
}
const shops = [
  { name: 'ครัวบ้านอิ่ม', category: 'อาหารตามสั่ง', menu: [
    ['ข้าวแกงกะหรี่ไก่', 65, 'rice'], ['บะหมี่หมูแดง', 55, 'noodles'], ['ข้าวไข่ดาวคู่', 40, 'egg'],
  ] },
  { name: 'กาแฟริมสวน', category: 'กาแฟและเบเกอรี่', menu: [
    ['อเมริกาโน่ร้อน', 45, 'coffee'], ['ครัวซองต์เนยสด', 55, 'croissant'], ['คุกกี้ช็อกโกแลต', 35, 'cookie'],
  ] },
] as const;
try {
  await db.$transaction(async tx => {
    for (const [i, shop] of shops.entries()) {
      const phone = '+1202555018' + i;
      const ownerId = id(i);
      const shopId = id(10 + i);
      await tx.user.upsert({ where: { id: ownerId }, update: {}, create: {
        id: ownerId, condoId: env.DEFAULT_CONDO_ID, nickname: ['ป้าอิ่ม (เดโม)', 'ปาล์ม (เดโม)'][i]!,
        room: 'A-040' + (i + 1), phoneEnc: cipher.encrypt(phone), phoneHash: hmac(env.PHONE_HASH_KEY, phone),
        phoneLast4: phone.slice(-4), pdpaConsentAt: new Date(),
      } });
      await tx.shop.upsert({ where: { id: shopId }, update: { photoUrl: photo(shop.menu[0][2]) }, create: {
        id: shopId, ownerId, condoId: env.DEFAULT_CONDO_ID, name: shop.name + ' (เดโม)', category: shop.category,
        mode: 'now', status: 'open', promptpayId: '0000000000', photoUrl: photo(shop.menu[0][2]),
      } });
      for (const [j, [name, baht, image]] of shop.menu.entries()) {
        const itemId = id(100 + i * 10 + j);
        await tx.menuItem.upsert({ where: { id: itemId }, update: { photoUrl: photo(image) }, create: {
          id: itemId, shopId, name, priceSatang: baht * 100, photoUrl: photo(image), sortOrder: j, recommended: true,
        } });
      }
    }
    const reviewerPhone = '+12025550182';
    await tx.user.upsert({ where: { id: id(2) }, update: {}, create: {
      id: id(2), condoId: env.DEFAULT_CONDO_ID, nickname: 'นนท์ (เดโม)', room: 'A-0403',
      phoneEnc: cipher.encrypt(reviewerPhone), phoneHash: hmac(env.PHONE_HASH_KEY, reviewerPhone),
      phoneLast4: reviewerPhone.slice(-4), pdpaConsentAt: new Date(),
    } });
    const listings = [
      ['เก้าอี้ไม้มือสอง', 'used', 'เฟอร์นิเจอร์', 450, 'chair', 'ไม้ยางพารา สภาพดี นัดรับที่ล็อบบี้ตึก A'],
      ['โคมไฟอ่านหนังสือ', 'used', 'ของใช้ในบ้าน', 180, 'lamp', 'ปรับแสงได้สามระดับ พร้อมสายชาร์จ'],
      ['พรีออเดอร์พลูด่างพร้อมกระถาง', 'preorder', 'ต้นไม้', 65, 'plant', 'ต้นเล็กสำหรับโต๊ะทำงาน รับที่ล็อบบี้ตึก B'],
    ] as const;
    for (const [i, [title, kind, category, baht, image, description]] of listings.entries()) {
      const listingId = id(200 + i);
      await tx.listing.upsert({ where: { id: listingId }, update: { photoUrls: [photo(image)] }, create: {
        id: listingId, condoId: env.DEFAULT_CONDO_ID, sellerId: id(i % 2), title: title + ' (เดโม)',
        kind, category, description, priceSatang: baht * 100, qty: kind === 'used' ? 1 : 8, photoUrls: [photo(image)],
        deliverAt: kind === 'preorder' ? new Date(Date.now() + 3 * 86400000) : null,
      } });
    }
    for (const [i, rating] of [5, 5].entries()) {
      const orderId = id(910 + i);
      const shopId = id(10 + i);
      const itemId = id(100 + i * 10);
      await tx.order.upsert({ where: { id: orderId }, update: {}, create: {
        id: orderId, condoId: env.DEFAULT_CONDO_ID, buyerId: id(2), checkoutId: orderId,
        shopId, status: 'completed', acceptedAt: new Date(), completedAt: new Date(), endedAt: new Date(),
        subtotalSatang: 6500, totalSatang: 6500,
        items: { create: { itemId, name: shops[i]!.menu[0][0], qty: 1, unitPriceSatang: 6500 } },
      } });
      await tx.review.upsert({ where: { orderId }, update: { rating, shopId }, create: {
        id: id(920 + i), orderId, reviewerId: id(2), shopId, rating,
        text: 'อาหารอร่อย ส่งไว ประทับใจครับ',
      } });
    }
  });
  console.log('Demo shops, menus and listings ready.');
} finally {
  await db.$disconnect();
}
