CREATE TYPE "ShopAvailabilityMode" AS ENUM ('schedule', 'manual');

ALTER TABLE "shops"
ADD COLUMN "availability_mode" "ShopAvailabilityMode" NOT NULL DEFAULT 'schedule';
