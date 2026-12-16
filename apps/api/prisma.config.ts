import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Client generation does not need a database connection. Migration commands
// still require DATABASE_URL and Prisma reports it if the URL is missing.
const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  ...(databaseUrl ? { datasource: { url: databaseUrl } } : {}),
});
