-- DropIndex
DROP INDEX IF EXISTS "accounts_stable_id_idx";

-- AlterTable
ALTER TABLE "accounts" DROP COLUMN IF EXISTS "stable_id";
