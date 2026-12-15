import { createPrisma } from '../src/db.js';
import { loadEnv } from '../src/env.js';

const env = loadEnv();
const url = new URL(env.DATABASE_URL);
if (env.NODE_ENV !== 'development' || url.hostname !== 'localhost' || url.pathname !== '/sunnymart') {
  throw new Error('Local development database required');
}
const db = createPrisma(env.DATABASE_URL);
const key = (suffix: number) => 'dec0f00d-2026-4000-8000-' + String(suffix).padStart(12, '0');
try {
  const session = await db.session.findFirstOrThrow({
    where: { revokedAt: null, expiresAt: { gt: new Date() }, user: { condoId: env.DEFAULT_CONDO_ID } },
    orderBy: { createdAt: 'desc' }, select: { userId: true },
  });
  const examples = [
    { shopId: key(10), itemId: key(100), listingId: null, name: 'ข้าวแกงกะหรี่ไก่', price: 6500 },
    { shopId: null, itemId: null, listingId: key(201), name: 'โคมไฟอ่านหนังสือ', price: 18000 },
  ];
  await db.$transaction(async tx => {
    for (const [index, item] of examples.entries()) {
      const id = key(900 + index);
      const placedAt = new Date(Date.now() - (index + 1) * 86400000);
      const endedAt = new Date(placedAt.getTime() + 30 * 60000);
      const order = await tx.order.upsert({ where: { id }, update: {}, create: {
        id, condoId: env.DEFAULT_CONDO_ID, buyerId: session.userId, checkoutId: id,
        shopId: item.shopId, listingId: item.listingId, status: index === 0 ? 'completed' : 'cancelled',
        placedAt, endedAt, note: 'รายการตัวอย่างในเครื่อง', subtotalSatang: item.price, totalSatang: item.price,
        ...(index === 0 ? { completedAt: endedAt, acceptedAt: placedAt, droppedAt: endedAt,
          payment: { create: { amountSatang: item.price, qrPayload: '', status: 'confirmed', confirmedAt: endedAt } }
        } : { cancelledAt: endedAt, cancelReason: 'ผู้ซื้อยกเลิกก่อนนัดรับ' }),
        items: { create: { itemId: item.itemId, name: item.name, qty: 1, unitPriceSatang: item.price } },
      } });
      console.log(order.number, order.status);
    }
  });
} finally {
  await db.$disconnect();
}
