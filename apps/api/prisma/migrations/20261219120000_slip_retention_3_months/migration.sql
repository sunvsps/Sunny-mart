-- Slips are now kept 3 months (90 days) after the order ends, down from 1 year.
-- Shorten the clock on slips already stored; the hourly job removes any now past it.
UPDATE "payments" p
SET "retain_until" = o."ended_at" + INTERVAL '90 days'
FROM "orders" o
WHERE p."order_id" = o."id"
  AND p."retain_until" IS NOT NULL
  AND o."ended_at" IS NOT NULL
  AND p."retain_until" > o."ended_at" + INTERVAL '90 days';
