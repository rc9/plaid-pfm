/*
  Warnings:

  - Added the required column `user_id` to the `accounts` table without a default value. This is not possible if the table is not empty.
  - Made the column `user_id` on table `plaid_links` required. This step will fail if there are existing NULL values in that column.

*/
-- DropForeignKey
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_item_id_fkey";

-- DropForeignKey
ALTER TABLE "plaid_links" DROP CONSTRAINT "plaid_links_user_id_fkey";

-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "user_id" TEXT NOT NULL,
ALTER COLUMN "item_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "plaid_links" ALTER COLUMN "user_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE INDEX "accounts_item_id_idx" ON "accounts"("item_id");

-- CreateIndex
CREATE INDEX "plaid_links_user_id_idx" ON "plaid_links"("user_id");

-- AddForeignKey
ALTER TABLE "plaid_links" ADD CONSTRAINT "plaid_links_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "plaid_links"("id") ON DELETE SET NULL ON UPDATE CASCADE;
