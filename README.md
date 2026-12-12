# SunnyMart

ตลาดซื้อขายของลูกบ้านในคอนโด (เริ่มที่ Life Sathorn Sierra Condo). MVP1.

## Stack

| Part | Tech |
| --- | --- |
| `apps/web` | React + TypeScript + Vite, installable PWA (relative base, ready to wrap with Capacitor for iOS/Android later) |
| `apps/api` | Node.js + TypeScript, Fastify, Prisma 7 + PostgreSQL |
| `packages/shared` | Zod schemas, enums and helpers shared by web and API |

## Run locally

```bash
pnpm install
docker compose up -d                 # Postgres on :5432 (or use your own)
cp apps/api/.env.example apps/api/.env
# fill DATA_ENCRYPTION_KEY and PHONE_HASH_KEY:
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
pnpm db:migrate && pnpm --filter @sunnymart/api db:generate && pnpm db:seed
pnpm dev                             # API :3000, web :5173 (proxies /api)
```

In dev, `SMS_PROVIDER=console` sends no SMS: the OTP is returned to the app and shown as a "โหมดทดสอบ" button.

Tests need a Postgres database `sunnymart_test` (override with `TEST_DATABASE_URL`): `pnpm test`.

## Data and privacy rules (PDPA)

- Login is phone OTP only. A verified phone can use the app right away, no admin approval.
- Full phone numbers are stored AES-256-GCM encrypted (`users.phone_enc`), looked up by HMAC (`phone_hash`). Only the last 4 digits are shown.
- App logs carry user ids only. Phones, OTP codes, tokens and chat text are redacted.
- `audit_logs` is append-only: a database trigger blocks UPDATE, and DELETE of rows younger than 1 year.
- Money is integer satang. The app never holds money: buyers pay the seller's PromptPay and upload a slip.

## Schema

`apps/api/prisma/schema.prisma` holds the 17 tables from the spec ERD (condos, users, shops, menu_items, option_groups, options, rounds, round_items, listings, orders, order_items, delivery_photos, payments, chat_messages, reviews, reports, audit_logs) plus two auth tables (otp_challenges, sessions).
