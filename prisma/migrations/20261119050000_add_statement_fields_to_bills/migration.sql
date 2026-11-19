-- AlterTable
ALTER TABLE "bills" ADD COLUMN "statement_date" TEXT,
ADD COLUMN "source" TEXT DEFAULT 'transaction_derived',
ADD COLUMN "is_finalized" BOOLEAN NOT NULL DEFAULT false;
