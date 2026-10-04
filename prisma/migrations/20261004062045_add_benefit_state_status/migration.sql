-- CreateEnum
CREATE TYPE "BenefitStatus" AS ENUM ('active', 'completed', 'expired');

-- AlterTable
ALTER TABLE "account_benefit_states" ADD COLUMN "status" "BenefitStatus" NOT NULL DEFAULT 'active';
