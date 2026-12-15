BEGIN;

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

-- Fresh databases still use TEXT here; deployed ACC databases can already use UUID.
-- Match the referenced column rather than assuming either migration history.
DO $$
DECLARE
  user_id_type regtype;
  target_id_type regtype;
BEGIN
  SELECT atttypid::regtype INTO user_id_type
  FROM pg_attribute
  WHERE attrelid = 'users'::regclass AND attname = 'id' AND NOT attisdropped;

  IF user_id_type IS NULL OR user_id_type NOT IN ('text'::regtype, 'uuid'::regtype) THEN
    RAISE EXCEPTION 'Unsupported users.id type: %', user_id_type;
  END IF;

  EXECUTE format('ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "target_user_id" %s', user_id_type);
  SELECT atttypid::regtype INTO target_id_type
  FROM pg_attribute
  WHERE attrelid = 'reports'::regclass AND attname = 'target_user_id' AND NOT attisdropped;

  IF target_id_type <> user_id_type THEN
    ALTER TABLE "reports" DROP CONSTRAINT IF EXISTS "reports_target_user_id_fkey";
    EXECUTE format(
      'ALTER TABLE "reports" ALTER COLUMN "target_user_id" TYPE %s USING "target_user_id"::%s',
      user_id_type, user_id_type
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reports_target_user_id_fkey'
      AND conrelid = 'reports'::regclass
  ) THEN
    ALTER TABLE "reports"
      ADD CONSTRAINT "reports_target_user_id_fkey"
      FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
