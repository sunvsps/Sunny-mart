ALTER TABLE "users" ADD COLUMN "line_subject" TEXT, ADD COLUMN "password_hash" TEXT;
CREATE UNIQUE INDEX "users_line_subject_key" ON "users"("line_subject");
