-- Residents can report a food shop's menu item; the API already accepted shopItemId but dropped it.
ALTER TABLE "reports" ADD COLUMN "menu_item_id" UUID;
ALTER TABLE "reports" ADD CONSTRAINT "reports_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" DROP CONSTRAINT IF EXISTS "reports_has_target";
ALTER TABLE "reports" ADD CONSTRAINT "reports_has_target" CHECK (
  "order_id" IS NOT NULL OR "listing_id" IS NOT NULL OR "post_id" IS NOT NULL
  OR "booking_id" IS NOT NULL OR "target_user_id" IS NOT NULL OR "menu_item_id" IS NOT NULL
);
