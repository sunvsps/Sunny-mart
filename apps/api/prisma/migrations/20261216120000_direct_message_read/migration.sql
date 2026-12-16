-- Unread tracking for market/service conversations.
ALTER TABLE "DirectMessage" ADD COLUMN "readAt" TIMESTAMP(3);
-- Messages sent before this change count as read, so nobody opens the app to a pile of old badges.
UPDATE "DirectMessage" SET "readAt" = "at";
