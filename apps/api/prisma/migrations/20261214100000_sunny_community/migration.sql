-- The deployment may have applied the preceding ALTER TABLE statements before
-- the foreign key failed. IF NOT EXISTS makes a rolled-back retry safe.
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "residentVerified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "juristicVerified" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Post"
  ADD COLUMN IF NOT EXISTS "photoUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "resolved" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "official" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "listings" ADD COLUMN IF NOT EXISTS "condition" TEXT;

ALTER TABLE "Booking"
  ADD COLUMN IF NOT EXISTS "rating" INTEGER,
  ADD COLUMN IF NOT EXISTS "review" TEXT;

ALTER TABLE "Provider"
  ADD COLUMN IF NOT EXISTS "portfolio" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "availableFrom" TIMESTAMP(3);

-- users.id is UUID in the deployed schema; target_user_id must use the same type.
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "target_user_id" UUID;
ALTER TABLE "reports" ALTER COLUMN "target_user_id" TYPE UUID USING "target_user_id"::uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reports_target_user_id_fkey'
      AND conrelid = 'reports'::regclass
  ) THEN
    ALTER TABLE "reports"
      ADD CONSTRAINT "reports_target_user_id_fkey"
      FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE SET NULL;
  END IF;
END $$;
