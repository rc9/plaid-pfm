-- CreateTable
CREATE TABLE "user_authentication" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'password',
    "provider_user_id" TEXT,
    "password_hash" TEXT,
    "password_salt" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_authentication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_authentication_user_id_idx" ON "user_authentication"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_authentication_user_id_provider_key" ON "user_authentication"("user_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "user_authentication_provider_provider_user_id_key" ON "user_authentication"("provider", "provider_user_id");

-- AddForeignKey
ALTER TABLE "user_authentication" ADD CONSTRAINT "user_authentication_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
