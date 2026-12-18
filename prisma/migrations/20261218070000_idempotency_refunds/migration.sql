-- MUST-gap fixes (2026-12-18): idempotency keys for order/payment
-- creation + admin refund state machine.
-- Idempotent: safe to re-run. Apply with `prisma migrate deploy`
-- (or psql) BEFORE relying on multi-instance idempotency/refunds;
-- until then the backend falls back to an in-process idempotency
-- store and refund endpoints return 503 REFUND_TABLE_UNAVAILABLE.

CREATE TABLE IF NOT EXISTS "IdempotencyRecord" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "responseJson" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "IdempotencyRecord_scope_key_key"
    ON "IdempotencyRecord"("scope", "key");
CREATE INDEX IF NOT EXISTS "IdempotencyRecord_expiresAt_idx"
    ON "IdempotencyRecord"("expiresAt");

DO $$ BEGIN
    CREATE TYPE "RefundStatus" AS ENUM (
        'REQUESTED', 'APPROVED', 'PROCESSING', 'COMPLETED', 'FAILED', 'MANUAL'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "RefundRequest" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "paymentId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "reason" TEXT,
    "note" TEXT,
    "gatewayRef" TEXT,
    "requestedBy" TEXT,
    "approvedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RefundRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "RefundRequest_orderId_status_idx"
    ON "RefundRequest"("orderId", "status");
CREATE INDEX IF NOT EXISTS "RefundRequest_status_createdAt_idx"
    ON "RefundRequest"("status", "createdAt");

DO $$ BEGIN
    ALTER TABLE "RefundRequest"
        ADD CONSTRAINT "RefundRequest_orderId_fkey"
        FOREIGN KEY ("orderId") REFERENCES "Order"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "RefundRequest"
        ADD CONSTRAINT "RefundRequest_paymentId_fkey"
        FOREIGN KEY ("paymentId") REFERENCES "Payment"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
