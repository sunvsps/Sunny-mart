import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      ADMIN_USERNAME: 'test-admin',
      ADMIN_PASSWORD: 'test-admin-password',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://sunny:sunny@localhost:5432/sunnymart_test',
      JWT_SECRET: 'test-secret-test-secret-test-secret-test',
      DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      PHONE_HASH_KEY: Buffer.alloc(32, 2).toString('base64'),
      SMS_PROVIDER: 'console',
      ENABLE_LEGACY_PHONE_LOGIN: 'true',
      DEFAULT_CONDO_ID: '00000000-0000-4000-8000-000000000002',
    },
  },
});
