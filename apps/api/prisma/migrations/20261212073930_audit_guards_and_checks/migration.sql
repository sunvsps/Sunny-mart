-- Audit log is append-only: no UPDATE ever, DELETE only for rows past the 1-year retention.
CREATE OR REPLACE FUNCTION audit_logs_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'audit_logs is append-only';
  END IF;
  IF TG_OP = 'DELETE' AND OLD."at" > now() - interval '1 year' THEN
    RAISE EXCEPTION 'audit_logs rows are kept for 1 year';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION audit_logs_guard();

-- Integrity rules Prisma can't express.
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_rating_range" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "orders" ADD CONSTRAINT "orders_shop_xor_listing" CHECK (("shop_id" IS NULL) <> ("listing_id" IS NULL));
ALTER TABLE "orders" ADD CONSTRAINT "orders_amounts_nonneg" CHECK ("subtotal_satang" >= 0 AND "total_satang" >= 0 AND "gp_satang" >= 0);
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_price_nonneg" CHECK ("price_satang" >= 0);
ALTER TABLE "options" ADD CONSTRAINT "options_extra_nonneg" CHECK ("extra_price_satang" >= 0);
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_qty_pos" CHECK ("qty" > 0);
ALTER TABLE "reports" ADD CONSTRAINT "reports_has_target" CHECK ("order_id" IS NOT NULL OR "listing_id" IS NOT NULL);
