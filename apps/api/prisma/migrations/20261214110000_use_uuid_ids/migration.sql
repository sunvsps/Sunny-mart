-- Convert in place so IDs, nullable references, indexes and CHECK constraints survive.
-- Already-UUID columns are safe to cast again. Invalid legacy IDs fail atomically.
BEGIN;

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
ALTER TABLE "reports" DROP CONSTRAINT "reports_target_user_id_fkey";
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

ALTER TABLE "Booking"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "providerId" TYPE UUID USING "providerId"::uuid,
  ALTER COLUMN "buyerId" TYPE UUID USING "buyerId"::uuid;

ALTER TABLE "Comment"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "postId" TYPE UUID USING "postId"::uuid,
  ALTER COLUMN "authorId" TYPE UUID USING "authorId"::uuid;

ALTER TABLE "Conversation"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "subjectId" TYPE UUID USING "subjectId"::uuid,
  ALTER COLUMN "buyerId" TYPE UUID USING "buyerId"::uuid,
  ALTER COLUMN "sellerId" TYPE UUID USING "sellerId"::uuid;

ALTER TABLE "DirectMessage"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "conversationId" TYPE UUID USING "conversationId"::uuid;

ALTER TABLE "Post"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "authorId" TYPE UUID USING "authorId"::uuid;

ALTER TABLE "PostLike"
  ALTER COLUMN "postId" TYPE UUID USING "postId"::uuid,
  ALTER COLUMN "userId" TYPE UUID USING "userId"::uuid;

ALTER TABLE "Provider"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "ownerId" TYPE UUID USING "ownerId"::uuid;

ALTER TABLE "ServicePackage"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "providerId" TYPE UUID USING "providerId"::uuid;

ALTER TABLE "audit_logs"
  ALTER COLUMN "condo_id" TYPE UUID USING "condo_id"::uuid,
  ALTER COLUMN "actor_id" TYPE UUID USING "actor_id"::uuid,
  ALTER COLUMN "target_id" TYPE UUID USING "target_id"::uuid;

ALTER TABLE "chat_messages"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "order_id" TYPE UUID USING "order_id"::uuid,
  ALTER COLUMN "sender_id" TYPE UUID USING "sender_id"::uuid;

ALTER TABLE "condos"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid;

ALTER TABLE "delivery_photos"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "order_id" TYPE UUID USING "order_id"::uuid;

ALTER TABLE "listings"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "condo_id" TYPE UUID USING "condo_id"::uuid,
  ALTER COLUMN "seller_id" TYPE UUID USING "seller_id"::uuid;

ALTER TABLE "menu_items"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "shop_id" TYPE UUID USING "shop_id"::uuid;

ALTER TABLE "notifications"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "user_id" TYPE UUID USING "user_id"::uuid;

ALTER TABLE "option_groups"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "item_id" TYPE UUID USING "item_id"::uuid;

ALTER TABLE "options"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "group_id" TYPE UUID USING "group_id"::uuid;

ALTER TABLE "order_items"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "order_id" TYPE UUID USING "order_id"::uuid,
  ALTER COLUMN "item_id" TYPE UUID USING "item_id"::uuid;

ALTER TABLE "orders"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "condo_id" TYPE UUID USING "condo_id"::uuid,
  ALTER COLUMN "buyer_id" TYPE UUID USING "buyer_id"::uuid,
  ALTER COLUMN "checkout_id" TYPE UUID USING "checkout_id"::uuid,
  ALTER COLUMN "shop_id" TYPE UUID USING "shop_id"::uuid,
  ALTER COLUMN "listing_id" TYPE UUID USING "listing_id"::uuid,
  ALTER COLUMN "round_id" TYPE UUID USING "round_id"::uuid;

ALTER TABLE "otp_challenges"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid;

ALTER TABLE "payments"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "order_id" TYPE UUID USING "order_id"::uuid;

ALTER TABLE "reports"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "reporter_id" TYPE UUID USING "reporter_id"::uuid,
  ALTER COLUMN "order_id" TYPE UUID USING "order_id"::uuid,
  ALTER COLUMN "listing_id" TYPE UUID USING "listing_id"::uuid,
  ALTER COLUMN "booking_id" TYPE UUID USING "booking_id"::uuid,
  ALTER COLUMN "post_id" TYPE UUID USING "post_id"::uuid,
  ALTER COLUMN "target_user_id" TYPE UUID USING "target_user_id"::uuid;

ALTER TABLE "reviews"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "order_id" TYPE UUID USING "order_id"::uuid,
  ALTER COLUMN "reviewer_id" TYPE UUID USING "reviewer_id"::uuid,
  ALTER COLUMN "shop_id" TYPE UUID USING "shop_id"::uuid;

ALTER TABLE "round_items"
  ALTER COLUMN "round_id" TYPE UUID USING "round_id"::uuid,
  ALTER COLUMN "item_id" TYPE UUID USING "item_id"::uuid;

ALTER TABLE "rounds"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "shop_id" TYPE UUID USING "shop_id"::uuid;

ALTER TABLE "sessions"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "user_id" TYPE UUID USING "user_id"::uuid;

ALTER TABLE "shops"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "condo_id" TYPE UUID USING "condo_id"::uuid,
  ALTER COLUMN "owner_id" TYPE UUID USING "owner_id"::uuid;

ALTER TABLE "users"
  ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
  ALTER COLUMN "condo_id" TYPE UUID USING "condo_id"::uuid;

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
ALTER TABLE "reports" ADD CONSTRAINT "reports_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "Post"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
