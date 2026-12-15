ALTER TABLE "reports" DROP CONSTRAINT "reports_has_target",
  ADD CONSTRAINT "reports_has_target" CHECK (
    "order_id" IS NOT NULL OR "listing_id" IS NOT NULL OR "post_id" IS NOT NULL
    OR "booking_id" IS NOT NULL OR "target_user_id" IS NOT NULL
  );
ALTER TABLE "orders" ADD COLUMN "first_reply_seconds" INTEGER;
