ALTER TYPE "ListingStatus" ADD VALUE 'pending';
ALTER TYPE "PaymentMethod" ADD VALUE 'external';

ALTER TABLE "users"
  ADD COLUMN "bank_name" TEXT,
  ADD COLUMN "bank_account_name" TEXT,
  ADD COLUMN "bank_account_enc" TEXT;

ALTER TABLE "payments"
  ADD COLUMN "instructions" TEXT;
