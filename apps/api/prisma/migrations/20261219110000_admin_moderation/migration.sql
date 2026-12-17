-- Admin moderation: suspend a shop, hide a review, hide a board comment.
ALTER TABLE "shops" ADD COLUMN "suspended_at" TIMESTAMP(3), ADD COLUMN "suspend_reason" TEXT;
ALTER TABLE "reviews" ADD COLUMN "hidden_at" TIMESTAMP(3);
ALTER TABLE "Comment" ADD COLUMN "hidden_at" TIMESTAMP(3);
