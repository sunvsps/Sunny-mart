-- The original UUID migration dropped these checks with their columns.
-- Restore them for databases that already applied that version, and retain them
-- on fresh databases using the in-place conversion. Validate existing data too.
BEGIN;
ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "orders_shop_xor_listing";
ALTER TABLE "orders" ADD CONSTRAINT "orders_shop_xor_listing"
  CHECK (("shop_id" IS NULL) <> ("listing_id" IS NULL));
ALTER TABLE "reports" DROP CONSTRAINT IF EXISTS "reports_has_target";
ALTER TABLE "reports" ADD CONSTRAINT "reports_has_target" CHECK (
  "order_id" IS NOT NULL OR "listing_id" IS NOT NULL OR "post_id" IS NOT NULL
  OR "booking_id" IS NOT NULL OR "target_user_id" IS NOT NULL
);
COMMIT;
