-- AlterTable
ALTER TABLE "accounts" ADD COLUMN "stable_id" TEXT;

-- Update existing accounts to have a stable_id default to id if null
UPDATE "accounts" SET "stable_id" = "id" WHERE "stable_id" IS NULL;

-- CreateIndex
CREATE INDEX "accounts_stable_id_idx" ON "accounts"("stable_id");
