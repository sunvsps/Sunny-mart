import { createPrisma } from '../src/db.js';
import { loadEnv } from '../src/env.js';

const env = loadEnv();
const database = new URL(env.DATABASE_URL);
if (env.NODE_ENV !== 'development' || database.hostname !== 'localhost' || database.pathname !== '/sunnymart') {
  throw new Error('Local development database required');
}

const db = createPrisma(env.DATABASE_URL);
const examples = [
  { id: 'da7a1000-2026-4000-8000-000000000001', title: 'โคมไฟตั้งโต๊ะ (เดโม)', kind: 'used' as const, category: 'เครื่องใช้ไฟฟ้า', condition: 'good', priceSatang: 25000, qty: 1, photo: '/demo-images/market-lamp.svg', status: 'active' as const, description: 'โคมไฟอ่านหนังสือ ปรับมุมได้ นัดรับที่ล็อบบี้' },
  { id: 'da7a1000-2026-4000-8000-000000000002', title: 'เก้าอี้ไม้ (เดโม)', kind: 'used' as const, category: 'เฟอร์นิเจอร์', condition: 'like_new', priceSatang: 35000, qty: 1, photo: '/demo-images/market-chair.svg', status: 'active' as const, description: 'เก้าอี้ไม้สภาพดี ใช้งานในห้องปลอดบุหรี่' },
  { id: 'da7a1000-2026-4000-8000-000000000003', title: 'พลูด่างพร้อมกระถาง (เดโม)', kind: 'preorder' as const, category: 'ต้นไม้', condition: null, priceSatang: 6500, qty: 8, photo: '/demo-images/plant.jpg', status: 'active' as const, description: 'ต้นเล็กสำหรับโต๊ะทำงาน รับของได้ที่ตึก A หรือ B' },
  { id: 'da7a1000-2026-4000-8000-000000000004', title: 'กระถางเซรามิก (เดโม)', kind: 'used' as const, category: 'ของใช้ในบ้าน', condition: 'good', priceSatang: 9000, qty: 1, photo: '/demo-images/market-pot.svg', status: 'pending' as const, description: 'กระถางเซรามิกสีครีม มีคนจอง นัดรับอยู่' },
  { id: 'da7a1000-2026-4000-8000-000000000005', title: 'กล่องเก็บของ (เดโม)', kind: 'used' as const, category: 'ของใช้ในบ้าน', condition: 'fair', priceSatang: 12000, qty: 1, photo: '/demo-images/market-box.svg', status: 'sold' as const, description: 'กล่องเก็บของพับได้ ขายแล้ว (รายการตัวอย่าง)' },
];

try {
  const seller = await db.user.findFirstOrThrow({
    where: { condoId: env.DEFAULT_CONDO_ID, nickname: 'Sunny', room: '706', status: 'active' },
    select: { id: true },
  });

  for (const item of examples) {
    await db.listing.upsert({
      where: { id: item.id },
      update: {
        sellerId: seller.id,
        title: item.title,
        kind: item.kind,
        category: item.category,
        condition: item.condition,
        description: item.description,
        priceSatang: item.priceSatang,
        qty: item.qty,
        photoUrls: [item.photo],
        pickup: ['A', 'B'],
        status: item.status,
        deliverAt: item.kind === 'preorder' ? new Date(Date.now() + 3 * 86400000) : null,
      },
      create: {
        id: item.id,
        condoId: env.DEFAULT_CONDO_ID,
        sellerId: seller.id,
        title: item.title,
        kind: item.kind,
        category: item.category,
        condition: item.condition,
        description: item.description,
        priceSatang: item.priceSatang,
        qty: item.qty,
        photoUrls: [item.photo],
        pickup: ['A', 'B'],
        status: item.status,
        deliverAt: item.kind === 'preorder' ? new Date(Date.now() + 3 * 86400000) : null,
      },
    });
  }
  console.log(`Created ${examples.length} local demo listings.`);
} finally {
  await db.$disconnect();
}
