-- CreateTable
CREATE TABLE "statements" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "statement_date" TEXT NOT NULL,
    "due_date" TEXT NOT NULL,
    "statement_amount" DOUBLE PRECISION NOT NULL,
    "minimum_due" DOUBLE PRECISION,
    "is_finalized" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'transaction_derived',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "statements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "statements_user_id_idx" ON "statements"("user_id");

-- CreateIndex
CREATE INDEX "statements_due_date_idx" ON "statements"("due_date");

-- CreateIndex
CREATE INDEX "statements_account_id_idx" ON "statements"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "statements_account_id_due_date_key" ON "statements"("account_id", "due_date");

-- AddForeignKey
ALTER TABLE "statements" ADD CONSTRAINT "statements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statements" ADD CONSTRAINT "statements_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
