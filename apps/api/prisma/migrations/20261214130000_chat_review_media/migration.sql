ALTER TABLE "chat_messages" ADD COLUMN "photo_key" TEXT;
ALTER TABLE "chat_messages" ADD COLUMN "read_at" TIMESTAMP(3);
ALTER TABLE "reviews" ADD COLUMN "photo_urls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
