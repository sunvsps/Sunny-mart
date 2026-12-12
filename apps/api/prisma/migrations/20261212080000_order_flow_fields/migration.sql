-- AlterEnum
BEGIN;
CREATE TYPE "OrderStatus_new" AS ENUM ('pending', 'accepted', 'dropped', 'completed', 'rejected', 'cancelled');
ALTER TABLE "public"."orders" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "orders" ALTER COLUMN "status" TYPE "OrderStatus_new" USING ("status"::text::"OrderStatus_new");
ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_old";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";
DROP TYPE "public"."OrderStatus_old";
ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'pending';
COMMIT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "pay_requested_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "shops" ALTER COLUMN "hours" DROP NOT NULL,
ALTER COLUMN "hours" DROP DEFAULT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "promptpay_id" TEXT;

