-- AlterTable
ALTER TABLE "accounts" DROP COLUMN IF EXISTS "liability_data";
ALTER TABLE "accounts" ADD COLUMN "next_payment_amount" DOUBLE PRECISION;
ALTER TABLE "accounts" ADD COLUMN "last_payment_amount" DOUBLE PRECISION;
ALTER TABLE "accounts" ADD COLUMN "last_payment_date" TEXT;
ALTER TABLE "accounts" ADD COLUMN "minimum_payment_amount" DOUBLE PRECISION;
