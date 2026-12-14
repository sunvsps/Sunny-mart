CREATE TABLE "listing_favorites" (
  "listing_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "listing_favorites_pkey" PRIMARY KEY ("listing_id", "user_id")
);

CREATE INDEX "listing_favorites_user_id_created_at_idx"
  ON "listing_favorites"("user_id", "created_at");

ALTER TABLE "listing_favorites"
  ADD CONSTRAINT "listing_favorites_listing_id_fkey"
  FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "listing_favorites"
  ADD CONSTRAINT "listing_favorites_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
