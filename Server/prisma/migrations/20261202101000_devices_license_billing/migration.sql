-- CreateEnum
CREATE TYPE "device_status" AS ENUM ('active', 'blocked', 'removed');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('bank', 'cash', 'gateway');

-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('pending', 'verified', 'rejected');

-- AlterEnum
ALTER TYPE "audit_actor_type" ADD VALUE 'device';

-- CreateTable
CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "device_uid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "device_code" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "os_version" TEXT,
    "app_version" TEXT NOT NULL,
    "credential_hash" TEXT NOT NULL,
    "status" "device_status" NOT NULL DEFAULT 'active',
    "activated_at" TIMESTAMP(3) NOT NULL,
    "last_seen_at" TIMESTAMP(3),
    "last_sync_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "method" "payment_method" NOT NULL,
    "reference" TEXT,
    "status" "payment_status" NOT NULL DEFAULT 'pending',
    "paid_at" TIMESTAMP(3) NOT NULL,
    "verified_by" UUID,
    "rejection_reason" TEXT,
    "period_start" TIMESTAMP(3),
    "period_end" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "devices_credential_hash_key" ON "devices"("credential_hash");

-- CreateIndex
CREATE INDEX "devices_tenant_id_status_idx" ON "devices"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "devices_store_id_idx" ON "devices"("store_id");

-- CreateIndex
CREATE UNIQUE INDEX "devices_tenant_id_device_uid_key" ON "devices"("tenant_id", "device_uid");

-- CreateIndex
CREATE UNIQUE INDEX "devices_tenant_id_device_code_key" ON "devices"("tenant_id", "device_code");

-- CreateIndex
CREATE INDEX "subscription_payments_tenant_id_created_at_idx" ON "subscription_payments"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "subscription_payments_status_idx" ON "subscription_payments"("status");

-- A bank/cash reference may only be submitted once per method (plan: unique
-- method + reference when reference exists). Prisma cannot express a partial
-- unique index, so it is added here by hand.
CREATE UNIQUE INDEX "subscription_payments_method_reference_key"
    ON "subscription_payments"("method", "reference")
    WHERE "reference" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
