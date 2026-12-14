-- Rewrite each table once. PostgreSQL rebuilds its indexes and checks on the
-- converted columns. Restore all references before committing the transaction.
BEGIN;

-- The same legacy key must map identically in primary keys, foreign keys,
-- polymorphic subjects and audit targets. Preserve existing UUIDs (checkouts).
CREATE FUNCTION pg_temp.sunny_uuid(old_id text) RETURNS uuid
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE
    WHEN old_id = 'life-sathorn-sierra' THEN '00000000-0000-4000-8000-000000000001'::uuid
    WHEN old_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN old_id::uuid
    ELSE overlay(overlay(md5('sunny-mart:' || old_id) placing '3' from 13 for 1) placing '8' from 17 for 1)::uuid
  END
$$;

ALTER TABLE "Booking" DROP CONSTRAINT "Booking_buyerId_fkey";
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_providerId_fkey";
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_authorId_fkey";
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_postId_fkey";
ALTER TABLE "Conversation" DROP CONSTRAINT "Conversation_buyerId_fkey";
ALTER TABLE "Conversation" DROP CONSTRAINT "Conversation_sellerId_fkey";
ALTER TABLE "DirectMessage" DROP CONSTRAINT "DirectMessage_conversationId_fkey";
ALTER TABLE "Post" DROP CONSTRAINT "Post_authorId_fkey";
ALTER TABLE "PostLike" DROP CONSTRAINT "PostLike_postId_fkey";
ALTER TABLE "PostLike" DROP CONSTRAINT "PostLike_userId_fkey";
ALTER TABLE "Provider" DROP CONSTRAINT "Provider_ownerId_fkey";
ALTER TABLE "ServicePackage" DROP CONSTRAINT "ServicePackage_providerId_fkey";
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_actor_id_fkey";
ALTER TABLE "chat_messages" DROP CONSTRAINT "chat_messages_order_id_fkey";
ALTER TABLE "chat_messages" DROP CONSTRAINT "chat_messages_sender_id_fkey";
ALTER TABLE "delivery_photos" DROP CONSTRAINT "delivery_photos_order_id_fkey";
ALTER TABLE "listings" DROP CONSTRAINT "listings_condo_id_fkey";
ALTER TABLE "listings" DROP CONSTRAINT "listings_seller_id_fkey";
ALTER TABLE "menu_items" DROP CONSTRAINT "menu_items_shop_id_fkey";
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_user_id_fkey";
ALTER TABLE "option_groups" DROP CONSTRAINT "option_groups_item_id_fkey";
ALTER TABLE "options" DROP CONSTRAINT "options_group_id_fkey";
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_item_id_fkey";
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_order_id_fkey";
ALTER TABLE "orders" DROP CONSTRAINT "orders_buyer_id_fkey";
ALTER TABLE "orders" DROP CONSTRAINT "orders_condo_id_fkey";
ALTER TABLE "orders" DROP CONSTRAINT "orders_listing_id_fkey";
ALTER TABLE "orders" DROP CONSTRAINT "orders_round_id_fkey";
ALTER TABLE "orders" DROP CONSTRAINT "orders_shop_id_fkey";
ALTER TABLE "payments" DROP CONSTRAINT "payments_order_id_fkey";
ALTER TABLE "reports" DROP CONSTRAINT "reports_booking_id_fkey";
ALTER TABLE "reports" DROP CONSTRAINT "reports_listing_id_fkey";
ALTER TABLE "reports" DROP CONSTRAINT "reports_order_id_fkey";
ALTER TABLE "reports" DROP CONSTRAINT "reports_post_id_fkey";
ALTER TABLE "reports" DROP CONSTRAINT "reports_reporter_id_fkey";
ALTER TABLE "reviews" DROP CONSTRAINT "reviews_order_id_fkey";
ALTER TABLE "reviews" DROP CONSTRAINT "reviews_reviewer_id_fkey";
ALTER TABLE "reviews" DROP CONSTRAINT "reviews_shop_id_fkey";
ALTER TABLE "round_items" DROP CONSTRAINT "round_items_item_id_fkey";
ALTER TABLE "round_items" DROP CONSTRAINT "round_items_round_id_fkey";
ALTER TABLE "rounds" DROP CONSTRAINT "rounds_shop_id_fkey";
ALTER TABLE "sessions" DROP CONSTRAINT "sessions_user_id_fkey";
ALTER TABLE "shops" DROP CONSTRAINT "shops_condo_id_fkey";
ALTER TABLE "shops" DROP CONSTRAINT "shops_owner_id_fkey";
ALTER TABLE "users" DROP CONSTRAINT "users_condo_id_fkey";

ALTER TABLE "condos"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id");

ALTER TABLE "users"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "condo_id" TYPE uuid USING pg_temp.sunny_uuid("condo_id");

ALTER TABLE "Provider"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "ownerId" TYPE uuid USING pg_temp.sunny_uuid("ownerId");

ALTER TABLE "ServicePackage"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "providerId" TYPE uuid USING pg_temp.sunny_uuid("providerId");

ALTER TABLE "Booking"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "providerId" TYPE uuid USING pg_temp.sunny_uuid("providerId"),
  ALTER COLUMN "buyerId" TYPE uuid USING pg_temp.sunny_uuid("buyerId");

ALTER TABLE "Post"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "authorId" TYPE uuid USING pg_temp.sunny_uuid("authorId");

ALTER TABLE "Comment"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "postId" TYPE uuid USING pg_temp.sunny_uuid("postId"),
  ALTER COLUMN "authorId" TYPE uuid USING pg_temp.sunny_uuid("authorId");

ALTER TABLE "PostLike"
  ALTER COLUMN "postId" TYPE uuid USING pg_temp.sunny_uuid("postId"),
  ALTER COLUMN "userId" TYPE uuid USING pg_temp.sunny_uuid("userId");

ALTER TABLE "Conversation"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "subjectId" TYPE uuid USING pg_temp.sunny_uuid("subjectId"),
  ALTER COLUMN "buyerId" TYPE uuid USING pg_temp.sunny_uuid("buyerId"),
  ALTER COLUMN "sellerId" TYPE uuid USING pg_temp.sunny_uuid("sellerId");

ALTER TABLE "DirectMessage"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "conversationId" TYPE uuid USING pg_temp.sunny_uuid("conversationId");

ALTER TABLE "otp_challenges"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id");

ALTER TABLE "sessions"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "user_id" TYPE uuid USING pg_temp.sunny_uuid("user_id");

ALTER TABLE "shops"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "condo_id" TYPE uuid USING pg_temp.sunny_uuid("condo_id"),
  ALTER COLUMN "owner_id" TYPE uuid USING pg_temp.sunny_uuid("owner_id");

ALTER TABLE "menu_items"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "shop_id" TYPE uuid USING pg_temp.sunny_uuid("shop_id");

ALTER TABLE "option_groups"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "item_id" TYPE uuid USING pg_temp.sunny_uuid("item_id");

ALTER TABLE "options"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "group_id" TYPE uuid USING pg_temp.sunny_uuid("group_id");

ALTER TABLE "rounds"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "shop_id" TYPE uuid USING pg_temp.sunny_uuid("shop_id");

ALTER TABLE "round_items"
  ALTER COLUMN "round_id" TYPE uuid USING pg_temp.sunny_uuid("round_id"),
  ALTER COLUMN "item_id" TYPE uuid USING pg_temp.sunny_uuid("item_id");

ALTER TABLE "listings"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "condo_id" TYPE uuid USING pg_temp.sunny_uuid("condo_id"),
  ALTER COLUMN "seller_id" TYPE uuid USING pg_temp.sunny_uuid("seller_id");

ALTER TABLE "orders"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "condo_id" TYPE uuid USING pg_temp.sunny_uuid("condo_id"),
  ALTER COLUMN "buyer_id" TYPE uuid USING pg_temp.sunny_uuid("buyer_id"),
  ALTER COLUMN "checkout_id" TYPE uuid USING pg_temp.sunny_uuid("checkout_id"),
  ALTER COLUMN "shop_id" TYPE uuid USING pg_temp.sunny_uuid("shop_id"),
  ALTER COLUMN "listing_id" TYPE uuid USING pg_temp.sunny_uuid("listing_id"),
  ALTER COLUMN "round_id" TYPE uuid USING pg_temp.sunny_uuid("round_id");

ALTER TABLE "order_items"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "order_id" TYPE uuid USING pg_temp.sunny_uuid("order_id"),
  ALTER COLUMN "item_id" TYPE uuid USING pg_temp.sunny_uuid("item_id");

ALTER TABLE "delivery_photos"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "order_id" TYPE uuid USING pg_temp.sunny_uuid("order_id");

ALTER TABLE "payments"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "order_id" TYPE uuid USING pg_temp.sunny_uuid("order_id");

ALTER TABLE "chat_messages"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "order_id" TYPE uuid USING pg_temp.sunny_uuid("order_id"),
  ALTER COLUMN "sender_id" TYPE uuid USING pg_temp.sunny_uuid("sender_id");

ALTER TABLE "reviews"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "order_id" TYPE uuid USING pg_temp.sunny_uuid("order_id"),
  ALTER COLUMN "reviewer_id" TYPE uuid USING pg_temp.sunny_uuid("reviewer_id"),
  ALTER COLUMN "shop_id" TYPE uuid USING pg_temp.sunny_uuid("shop_id");

ALTER TABLE "reports"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "reporter_id" TYPE uuid USING pg_temp.sunny_uuid("reporter_id"),
  ALTER COLUMN "order_id" TYPE uuid USING pg_temp.sunny_uuid("order_id"),
  ALTER COLUMN "listing_id" TYPE uuid USING pg_temp.sunny_uuid("listing_id"),
  ALTER COLUMN "post_id" TYPE uuid USING pg_temp.sunny_uuid("post_id"),
  ALTER COLUMN "booking_id" TYPE uuid USING pg_temp.sunny_uuid("booking_id");

ALTER TABLE "notifications"
  ALTER COLUMN "id" TYPE uuid USING pg_temp.sunny_uuid("id"),
  ALTER COLUMN "user_id" TYPE uuid USING pg_temp.sunny_uuid("user_id");

ALTER TABLE "audit_logs"
  ALTER COLUMN "condo_id" TYPE uuid USING pg_temp.sunny_uuid("condo_id"),
  ALTER COLUMN "actor_id" TYPE uuid USING pg_temp.sunny_uuid("actor_id"),
  ALTER COLUMN "target_id" TYPE uuid USING pg_temp.sunny_uuid("target_id");

-- Keep existing in-app notifications navigable.
UPDATE "notifications"
SET href = regexp_replace(href, '[^/]+$', pg_temp.sunny_uuid(substring(href from '[^/]+$'))::text)
WHERE href ~ '^/(order|board|svc/booking)/[a-zA-Z0-9_-]+$';

ALTER TABLE "users" ADD CONSTRAINT "users_condo_id_fkey" FOREIGN KEY ("condo_id") REFERENCES "condos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Provider" ADD CONSTRAINT "Provider_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServicePackage" ADD CONSTRAINT "ServicePackage_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Post" ADD CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PostLike" ADD CONSTRAINT "PostLike_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PostLike" ADD CONSTRAINT "PostLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DirectMessage" ADD CONSTRAINT "DirectMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "shops" ADD CONSTRAINT "shops_condo_id_fkey" FOREIGN KEY ("condo_id") REFERENCES "condos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shops" ADD CONSTRAINT "shops_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "option_groups" ADD CONSTRAINT "option_groups_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "options" ADD CONSTRAINT "options_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "option_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "round_items" ADD CONSTRAINT "round_items_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "round_items" ADD CONSTRAINT "round_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "menu_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listings" ADD CONSTRAINT "listings_condo_id_fkey" FOREIGN KEY ("condo_id") REFERENCES "condos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "listings" ADD CONSTRAINT "listings_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_condo_id_fkey" FOREIGN KEY ("condo_id") REFERENCES "condos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "menu_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "delivery_photos" ADD CONSTRAINT "delivery_photos_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "Post"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DROP FUNCTION pg_temp.sunny_uuid(text);
COMMIT;
