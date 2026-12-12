import { buildApp } from './app.js';
import { createPrisma } from './db.js';
import { loadEnv } from './env.js';

const env = loadEnv();
const db = createPrisma(env.DATABASE_URL);
const app = await buildApp({ env, db });

const shutdown = async () => {
  await app.close();
  await db.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: env.PORT, host: '0.0.0.0' });
