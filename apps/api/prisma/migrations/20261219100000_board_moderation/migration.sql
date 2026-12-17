-- Board: show when a post or comment was edited, and let authors remove their own comments.
ALTER TABLE "Post" ADD COLUMN "edited_at" TIMESTAMP(3);
ALTER TABLE "Comment" ADD COLUMN "edited_at" TIMESTAMP(3);
ALTER TABLE "Comment" ADD COLUMN "deleted_at" TIMESTAMP(3);
