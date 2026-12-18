import { purgeExpiredDeliveryPhotos, purgeOrphanPublicPhotos, runJobs } from './jobs.js';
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

if (env.RUN_JOBS === 'true') {
  const tick = () => runJobs({ db, storage: app.deps.storage, cipher: app.deps.cipher, log: app.log }).catch((err) => app.log.error({ err }, 'jobs failed'));
  void tick();
  setInterval(tick, 60_000).unref();
  const photoTick = () => purgeExpiredDeliveryPhotos({ db, storage: app.deps.storage, log: app.log }).catch((err) => app.log.error({ err }, 'delivery photo cleanup failed'));
  void photoTick();
  setInterval(photoTick, 12 * 60 * 60_000).unref();
  const orphanTick = () => purgeOrphanPublicPhotos({ db, storage: app.deps.storage, log: app.log }).catch((err) => app.log.error({ err }, 'unused photo cleanup failed'));
  void orphanTick();
  setInterval(orphanTick, 6 * 60 * 60_000).unref();
}
