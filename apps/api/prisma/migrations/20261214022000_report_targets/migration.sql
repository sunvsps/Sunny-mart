ALTER TABLE "reports" DROP CONSTRAINT IF EXISTS "reports_has_target";
ALTER TABLE "reports" ADD CONSTRAINT "reports_has_target" CHECK ("order_id" IS NOT NULL OR "listing_id" IS NOT NULL OR "post_id" IS NOT NULL OR "booking_id" IS NOT NULL);
