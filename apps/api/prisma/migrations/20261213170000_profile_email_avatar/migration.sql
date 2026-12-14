-- หน้า "ฉัน": optional verified email and a profile photo.
ALTER TABLE "users" ADD COLUMN "email" TEXT;
ALTER TABLE "users" ADD COLUMN "email_verified_at" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "avatar_url" TEXT;
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
