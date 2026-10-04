-- CreateTable
CREATE TABLE "account_benefit_states" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "benefit_id" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "spent_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "last_transaction_date_applied" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_benefit_states_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "account_benefit_states_account_id_idx" ON "account_benefit_states"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "account_benefit_states_account_id_benefit_id_key" ON "account_benefit_states"("account_id", "benefit_id");

-- AddForeignKey
ALTER TABLE "account_benefit_states" ADD CONSTRAINT "account_benefit_states_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
