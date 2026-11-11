-- AlterTable
ALTER TABLE "bills" DROP COLUMN "is_due_date_overridden";
ALTER TABLE "bills" ADD COLUMN "due_date_override" TEXT;

-- CreateIndex
CREATE INDEX "bills_due_date_override_idx" ON "bills"("due_date_override");
