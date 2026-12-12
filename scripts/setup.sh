#!/usr/bin/env bash
# One-shot local setup for SunnyMart (macOS / Linux).
# Usage: ./scripts/setup.sh        (run from the repo root, safe to run again)
set -euo pipefail
cd "$(dirname "$0")/.."

red() { printf '\033[31m%s\033[0m\n' "$*"; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }

# 1. Node 22+
if ! command -v node >/dev/null; then
  red "ไม่พบ Node.js — ติดตั้งด้วย: brew install node@22"; exit 1
fi
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$NODE_MAJOR" -lt 22 ]; then
  red "Node $(node -v) เก่าเกินไป ต้องใช้ 22 ขึ้นไป"
  echo "  brew install node@22"
  echo "  echo 'export PATH=\"$(brew --prefix 2>/dev/null || echo /opt/homebrew)/opt/node@22/bin:\$PATH\"' >> ~/.zshrc && source ~/.zshrc"
  exit 1
fi
green "✓ Node $(node -v)"

# 2. pnpm
if ! command -v pnpm >/dev/null; then
  red "ไม่พบ pnpm — ติดตั้งด้วย: brew install pnpm  (หรือ npm install -g pnpm)"; exit 1
fi
green "✓ pnpm $(pnpm -v)"

# 3. API env file with fresh keys
ENV=apps/api/.env
if [ ! -f "$ENV" ]; then
  K1=$(openssl rand -base64 32); K2=$(openssl rand -base64 32); JWT=$(openssl rand -base64 48)
  awk -v k1="$K1" -v k2="$K2" -v jwt="$JWT" '
    /^DATA_ENCRYPTION_KEY=/ { print "DATA_ENCRYPTION_KEY=" k1; next }
    /^PHONE_HASH_KEY=/      { print "PHONE_HASH_KEY=" k2; next }
    /^JWT_SECRET=/          { print "JWT_SECRET=" jwt; next }
    { print }' apps/api/.env.example > "$ENV"
  green "✓ สร้าง $ENV พร้อมกุญแจเข้ารหัสใหม่"
else
  green "✓ มี $ENV อยู่แล้ว (ไม่เขียนทับ)"
fi

# 4. Packages
pnpm install
green "✓ ติดตั้งแพ็กเกจแล้ว"

# 5. Database
DB_URL=$(grep '^DATABASE_URL=' "$ENV" | cut -d= -f2-)
if ! (cd apps/api && pnpm exec prisma migrate deploy); then
  red "ต่อฐานข้อมูลไม่ได้ที่ $DB_URL"
  echo "  Docker:   docker compose up -d   (แล้วรันสคริปต์นี้ใหม่)"
  echo "  Homebrew: brew services start postgresql@16 && createuser -s sunny && psql postgres -c \"ALTER USER sunny PASSWORD 'sunny';\" && createdb -O sunny sunnymart"
  exit 1
fi
(cd apps/api && pnpm exec prisma generate && pnpm exec prisma db seed)
green "✓ ฐานข้อมูลพร้อม"

echo
green "เสร็จแล้ว! รัน: pnpm dev   แล้วเปิด http://localhost:5173"
