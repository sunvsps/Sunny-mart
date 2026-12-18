# SunnyMart

ตลาดซื้อขายของลูกบ้านในคอนโด (เริ่มที่ Life Sathorn Sierra Condo). MVP1.

## Stack

| Part | Tech |
| --- | --- |
| `apps/web` | React + TypeScript + Vite, installable PWA (relative base, ready to wrap with Capacitor for iOS/Android later) |
| `apps/api` | Node.js + TypeScript, Fastify, Prisma 7 + PostgreSQL |
| `packages/shared` | Zod schemas, enums and helpers shared by web and API |

## รันในเครื่อง (Run locally)

### สิ่งที่ต้องมี
| ของ | ติดตั้ง (Mac) | เช็ก |
| --- | --- | --- |
| Node.js **22 ขึ้นไป** | `brew install node@22` แล้วตั้ง PATH (ดูด้านล่าง) | `node -v` → v22.x |
| pnpm | `brew install pnpm` | `pnpm -v` |
| PostgreSQL 16 | Docker Desktop **หรือ** `brew install postgresql@16` | |

### วิธีเร็ว (สคริปต์เดียว)
```bash
# เปิดฐานข้อมูลก่อน เลือกอย่างใดอย่างหนึ่ง
docker compose up -d                       # ถ้ามี Docker
# หรือ
brew services start postgresql@16
createuser -s sunny
psql postgres -c "ALTER USER sunny PASSWORD 'sunny';"
createdb -O sunny sunnymart

# แล้วรัน (ในโฟลเดอร์โปรเจกต์)
pnpm bootstrap  # เช็ก Node/pnpm, สร้าง apps/api/.env พร้อมกุญแจ, install, สร้างตาราง, ใส่ข้อมูลคอนโด
pnpm dev        # API :3000 + หน้าเว็บ :5173
```
เปิด **http://localhost:5173**

### ล็อกอินตอนทดสอบ
- ใส่เบอร์มือถือไทยอะไรก็ได้ → กด "ขอรหัส OTP" → กดปุ่ม **"โหมดทดสอบ: ใส่รหัส …"** (ไม่มี SMS ส่งออกจริง)
- อยากลองเป็นร้านและลูกค้าพร้อมกัน: เปิดอีกหน้าต่างแบบ Incognito แล้วสมัครอีกเบอร์
- หน้าแอดมิน (`/#/admin`) ใช้ล็อกอินแอดมินแยกจากบัญชีลูกบ้านเสมอ:
  - บัญชีหลัก: กำหนด `ADMIN_USERNAME` และ `ADMIN_PASSWORD` (อย่างน้อย 12 ตัว) ใน environment ของ API แล้วรีสตาร์ต API
  - ล็อกอินของแต่ละคน (แนะนำ ประวัติการทำงานจะบอกได้ว่าใครทำอะไร): `pnpm --filter @sunnymart/api admin-account <username>` แล้วเอาบรรทัดที่ได้ไปใส่ใน `ADMIN_ACCOUNTS` (หลายคนคั่นด้วยจุลภาค) สคริปต์จะให้รหัสสำหรับแอปยืนยันตัวตน (Google Authenticator ฯลฯ) ด้วย ตอนเข้าสู่ระบบต้องกรอกรหัส 6 หลัก ถ้าไม่ต้องการให้ใส่ `--no-2fa`
  - ถอดสิทธิ์ใคร: ลบบรรทัดของคนนั้นออกจาก `ADMIN_ACCOUNTS` แล้วรีสตาร์ต API ล็อกอินที่ค้างอยู่ใช้ไม่ได้ทันที
  - เพิ่มรหัส 6 หลักให้บัญชีหลัก: ใส่รหัสจากสคริปต์ลงใน `ADMIN_TOTP_SECRET`
- ผู้รับแจ้งเตือนแอดมิน (ลูกบ้านที่ได้แจ้งเตือนเมื่อมีเรื่องร้องเรียนใหม่ และเห็นทางลัด "แอดมินคอนโด" ในแท็บ "ฉัน"): ตั้งจากหน้าแอดมิน › สมาชิก หรือ `pnpm --filter @sunnymart/api make-admin 08xxxxxxxx` บทบาทนี้ไม่ใช่ล็อกอินแอดมิน
- ลองบนมือถือใน Wi-Fi เดียวกัน: `pnpm --filter @sunnymart/web dev --host` แล้วเปิด `http://<IP เครื่อง Mac>:5173`

### ทีละขั้น (ถ้าไม่ใช้สคริปต์)
```bash
pnpm install
cp apps/api/.env.example apps/api/.env
openssl rand -base64 32    # รัน 2 ครั้ง เอาไปใส่ DATA_ENCRYPTION_KEY และ PHONE_HASH_KEY ใน apps/api/.env
pnpm --filter @sunnymart/api db:deploy
pnpm --filter @sunnymart/api db:generate
pnpm db:seed
pnpm dev
```

### แก้ปัญหาที่เจอบ่อย
| อาการ | วิธีแก้ |
| --- | --- |
| `Unsupported engine ... current: v20` หรือ install ไม่ผ่าน | Node เก่าไป `brew install node@22` แล้ว `echo 'export PATH="/opt/homebrew/opt/node@22/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc` (Mac Intel ใช้ `/usr/local/opt/...`) เปิด Terminal ใหม่ เช็ก `node -v` แล้ว `pnpm install` อีกครั้ง |
| `sh: prisma: command not found` | `pnpm install` ยังไม่สำเร็จ (มักเพราะ Node เก่า) แก้ Node ก่อนแล้ว `pnpm install` ใหม่ |
| `corepack enable` ใช้ไม่ได้ | `brew install pnpm` หรือ `npm install -g pnpm` |
| คำสั่ง `node -e ... crypto` ใช้ไม่ได้ | ใช้ `openssl rand -base64 32` แทน หรือใช้ `pnpm bootstrap` ซึ่งสร้างกุญแจให้ |
| `Can't reach database server` / `P1001` | ฐานข้อมูลยังไม่เปิด: `docker compose up -d` หรือ `brew services start postgresql@16` |
| `password authentication failed for user "sunny"` | สร้าง user ตามคำสั่ง Homebrew ด้านบน หรือแก้ `DATABASE_URL` ใน `apps/api/.env` ให้ตรงกับ Postgres ของคุณ |
| `Cannot find module './generated/prisma/client.js'` | `pnpm --filter @sunnymart/api db:generate` |
| `default condo ... is missing` ตอนสมัคร | `pnpm db:seed` |
| `EADDRINUSE :3000` หรือ `:5173` | มีโปรแกรมใช้พอร์ตอยู่ `lsof -i :3000` แล้วปิดตัวนั้น |
| ขอรหัส OTP บ่อยแล้วโดนบล็อก | รอ 60 วินาทีต่อเบอร์ หรือรีสตาร์ต `pnpm dev` (ลิมิตต่อ IP อยู่ในหน่วยความจำ) |

ทดสอบ: ต้องมีฐานข้อมูล `sunnymart_test` (`createdb -O sunny sunnymart_test`) แล้ว `pnpm test`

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

Background jobs (every minute in the API process): auto-cancel orders not accepted in 15 minutes, close rounds at cut-off, hard-delete chat 12h after an order ends, delete slips 3 months after the order ends and audit rows after 1 year.

## Not in MVP1 yet

- Real SMS OTP provider (dev prints the code), LINE OA notifications (Web Push with sound is in: see [docs/push-notifications.md](docs/push-notifications.md))
- Object storage bucket for photos (local disk now; swap `LocalStorage` for S3/R2), Sentry and uptime checks
- AI features are MVP2 (see the Obsidian backlog)
