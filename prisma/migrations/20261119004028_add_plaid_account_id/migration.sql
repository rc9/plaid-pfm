-- AlterTable
ALTER TABLE "accounts" ADD COLUMN "plaid_account_id" TEXT;

-- Populate existing plaid_account_id from id for existing accounts
UPDATE "accounts" SET "plaid_account_id" = "id" WHERE "plaid_account_id" IS NULL;

-- CreateIndex
CREATE INDEX "accounts_plaid_account_id_idx" ON "accounts"("plaid_account_id");
