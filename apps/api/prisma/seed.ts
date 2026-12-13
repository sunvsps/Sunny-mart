import 'dotenv/config';
import { createPrisma } from '../src/db.js';

const db = createPrisma(process.env.DATABASE_URL!);
const id = process.env.DEFAULT_CONDO_ID ?? 'life-sathorn-sierra';

await db.condo.upsert({
  where: { id },
  update: {},
  create: {
    id,
    name: 'Life Sathorn Sierra Condo',
    pickupPoints: [
      { code: 'A', label: 'ช่องส่งอาหารตึก A' },
      { code: 'B', label: 'ช่องส่งอาหารตึก B' },
      { code: 'door', label: 'หน้าห้อง' },
    ],
  },
});
console.log(`seeded condo ${id}`);
await db.$disconnect();
