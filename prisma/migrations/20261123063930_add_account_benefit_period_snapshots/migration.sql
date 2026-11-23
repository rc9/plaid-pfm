-- CreateTable
CREATE TABLE "account_benefit_period_snapshots" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "benefit_id" TEXT NOT NULL,
    "period_label" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "spent_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" "BenefitStatus" NOT NULL DEFAULT 'expired',
    "last_transaction_date_applied" TEXT,
    "matching_transaction_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_benefit_period_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_benefit_period_snapshots_account_id_benefit_id_peri_key" ON "account_benefit_period_snapshots"("account_id", "benefit_id", "period_start");

-- AddForeignKey
ALTER TABLE "account_benefit_period_snapshots" ADD CONSTRAINT "account_benefit_period_snapshots_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
