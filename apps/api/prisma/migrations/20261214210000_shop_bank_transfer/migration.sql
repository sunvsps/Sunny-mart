CREATE TYPE "PaymentMethod" AS ENUM ('promptpay', 'bank');

ALTER TABLE "shops"
  ALTER COLUMN "promptpay_id" DROP NOT NULL,
  ADD COLUMN "payment_method" "PaymentMethod" NOT NULL DEFAULT 'promptpay',
  ADD COLUMN "promptpay_name" TEXT,
  ADD COLUMN "bank_name" TEXT,
  ADD COLUMN "bank_account_name" TEXT,
  ADD COLUMN "bank_account_no" TEXT;

UPDATE "shops" AS shop
SET "promptpay_name" = owner."nickname"
FROM "users" AS owner
WHERE owner."id" = shop."owner_id";

ALTER TABLE "payments"
  ALTER COLUMN "qr_payload" DROP NOT NULL,
  ADD COLUMN "method" "PaymentMethod" NOT NULL DEFAULT 'promptpay',
  ADD COLUMN "promptpay_name" TEXT,
  ADD COLUMN "bank_name" TEXT,
  ADD COLUMN "bank_account_name" TEXT,
  ADD COLUMN "bank_account_no" TEXT;

UPDATE "payments" AS payment
SET "promptpay_name" = owner."nickname"
FROM "orders" AS order_row
JOIN "shops" AS shop ON shop."id" = order_row."shop_id"
JOIN "users" AS owner ON owner."id" = shop."owner_id"
WHERE payment."order_id" = order_row."id" AND payment."method" = 'promptpay';
