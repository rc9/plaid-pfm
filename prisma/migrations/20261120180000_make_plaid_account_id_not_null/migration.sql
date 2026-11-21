-- Populate existing plaid_account_id from id for existing accounts if any nulls remain
UPDATE "accounts" SET "plaid_account_id" = "id" WHERE "plaid_account_id" IS NULL;

-- AlterTable
ALTER TABLE "accounts" ALTER COLUMN "plaid_account_id" SET NOT NULL;
