ALTER TABLE "payments" ADD COLUMN "promptpay_id" TEXT;
ALTER TABLE "orders" ADD COLUMN "handover" TEXT, ADD COLUMN "meet_place" TEXT, ADD COLUMN "meet_at" TEXT;
ALTER TABLE "Conversation" ADD COLUMN "agreedPriceSatang" INTEGER;
ALTER TABLE "DirectMessage" ADD COLUMN "offerSatang" INTEGER;
