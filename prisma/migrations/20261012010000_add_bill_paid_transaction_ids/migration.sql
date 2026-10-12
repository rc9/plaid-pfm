-- AlterTable
ALTER TABLE "bills" ADD COLUMN "paid_transaction_ids" TEXT[] NOT NULL DEFAULT '{}';
