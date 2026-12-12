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
pnpm --filter @sunnymart/api db:deploy && pnpm --filter @sunnymart/api db:generate && pnpm db:seed
pnpm dev                             # API :3000, web :5173 (proxies /api) → open http://localhost:5173
```

Make yourself admin after signing up in the app: `pnpm --filter @sunnymart/api make-admin 08xxxxxxxx`.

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

## What MVP1 does

| Who | Screens |
| --- | --- |
| Buyer | Home (⚡ สั่งได้เลย / 🛵 พรีออเดอร์ / 🛍 ของมือสอง, search), shop page with option sheet, multi-shop cart (default building A/B), order page with steps, bag photo + slot, PromptPay QR + slip upload, chat, review, report |
| Seller | Open shop instantly, normal vs pre-order mode (one at a time, locked while a round has orders), open/busy/paused, new/cooking/awaiting-pay/done tabs with 5-min countdown, prep-time chips, drop with photo + slot, slip check + confirm, Add Menu with photo and option-group templates, sold out today/indefinite, import menu from an OpenChat post, rounds (limits, kitchen sheet, notify everyone to pay in one tap), POS summary with chase list, pagination and CSV, OpenChat invite text |
| Admin | System health today, reports, suspend/unsuspend, hide listings/menus, GP per shop, audit log, full phone and slip view with a logged reason |

Background jobs (every minute in the API process): auto-cancel orders not accepted in 15 minutes, close rounds at cut-off, hard-delete chat 12h after an order ends, delete slips and audit rows after 1 year.

## Not in MVP1 yet

- Real SMS OTP provider (dev prints the code), LINE OA notifications (buyers/sellers see updates by polling for now)
- Object storage bucket for photos (local disk now; swap `LocalStorage` for S3/R2), Sentry and uptime checks
- AI features are MVP2 (see the Obsidian backlog)
