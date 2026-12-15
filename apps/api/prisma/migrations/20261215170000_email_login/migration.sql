-- Existing phone accounts remain valid. New accounts may use verified email only.
ALTER TABLE "users" ALTER COLUMN "phone_enc" DROP NOT NULL,
  ALTER COLUMN "phone_hash" DROP NOT NULL,
  ALTER COLUMN "phone_last4" DROP NOT NULL,
  ADD COLUMN "google_subject" TEXT;
CREATE UNIQUE INDEX "users_google_subject_key" ON "users"("google_subject");
