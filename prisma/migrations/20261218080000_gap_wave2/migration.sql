-- Gap wave-2 (2026-12-18): admin JWT revocation + password reset +
-- audit log, money Float -> Decimal(12,2), explicit payment state.
-- Idempotent: safe to re-run. Apply with `prisma migrate deploy`
-- (or psql) then `prisma generate` BEFORE deploying this code:
-- the new code reads User.tokenVersion / Payment.status and writes
-- AdminAuditLog. Money values are rounded to the paisa on conversion
-- (floats like 39.999999 become 40.00).

-- ── 1. User: token revocation + password reset ─────────────────────
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordResetTokenHash" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordResetExpiresAt" TIMESTAMP(3);

-- ── 2. Admin audit log ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorEmail" TEXT,
    "actorRole" TEXT,
    "action" TEXT NOT NULL,
    "method" TEXT,
    "path" TEXT,
    "targetType" TEXT,
    "targetId" TEXT,
    "statusCode" INTEGER,
    "ip" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AdminAuditLog_actorId_createdAt_idx"
    ON "AdminAuditLog"("actorId", "createdAt");
CREATE INDEX IF NOT EXISTS "AdminAuditLog_action_createdAt_idx"
    ON "AdminAuditLog"("action", "createdAt");
CREATE INDEX IF NOT EXISTS "AdminAuditLog_createdAt_idx"
    ON "AdminAuditLog"("createdAt");

-- ── 3. Money Float -> Decimal(12,2) ────────────────────────────────
DO $$
DECLARE
    col RECORD;
BEGIN
    FOR col IN
        SELECT * FROM (VALUES
            ('Kiosk', 'totalRevenue'),
            ('Customer', 'totalSpent'),
            ('Order', 'totalAmount'),
            ('Order', 'paidAmount'),
            ('Payment', 'amount'),
            ('PhotoJob', 'unitPrice'),
            ('PhotoJob', 'totalAmount'),
            ('DesignJob', 'unitPrice'),
            ('DesignJob', 'totalAmount'),
            ('DocumentJob', 'totalAmount'),
            ('ReprintLog', 'amountPaid'),
            ('TemplateJob', 'totalAmount'),
            ('RefundRequest', 'amount'),
            ('Config', 'bwPrice'),
            ('Config', 'colorPrice'),
            ('Config', 'photo4RPrice'),
            ('Config', 'visitingCard100'),
            ('Config', 'priceDesignVisitingCard'),
            ('Config', 'priceDesignIdCardStudent'),
            ('Config', 'priceDesignIdCardOffice'),
            ('Config', 'priceDesignBanner'),
            ('Config', 'priceDesignPoster'),
            ('Config', 'priceDesignLeaflet'),
            ('Config', 'priceDesignWeddingCard'),
            ('Config', 'priceDesignMiladCard'),
            ('Config', 'priceDesignCashMemo'),
            ('Config', 'priceDesignInvoice'),
            ('Config', 'priceDocCvResume'),
            ('Config', 'priceDocBiodata'),
            ('Config', 'priceDocLegalDeed'),
            ('Config', 'priceDocAffidavit'),
            ('Config', 'priceDocGeneralTyping'),
            ('Config', 'priceDocGovtForm')
        ) AS t(tbl, colname)
    LOOP
        -- Only convert when the table/column exists and is not already
        -- numeric(12,2); re-running this migration is a no-op.
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = col.tbl AND column_name = col.colname
              AND NOT (data_type = 'numeric' AND numeric_precision = 12
                       AND numeric_scale = 2)
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I ALTER COLUMN %I TYPE NUMERIC(12,2) '
                'USING ROUND(%I::numeric, 2)',
                col.tbl, col.colname, col.colname);
        END IF;
    END LOOP;
    -- Commission percent: Decimal(5,2).
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Kiosk' AND column_name = 'commissionRate'
          AND NOT (data_type = 'numeric' AND numeric_precision = 5
                   AND numeric_scale = 2)
    ) THEN
        ALTER TABLE "Kiosk" ALTER COLUMN "commissionRate"
            TYPE NUMERIC(5,2) USING ROUND("commissionRate"::numeric, 2);
    END IF;
END $$;

-- ── 4. Payment state machine ───────────────────────────────────────
DO $$ BEGIN
    CREATE TYPE "PaymentState" AS ENUM (
        'INITIATED', 'SETTLED', 'FAILED', 'REFUNDED'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "status" "PaymentState"
    NOT NULL DEFAULT 'INITIATED';
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "settledAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "Payment_status_settledAt_idx"
    ON "Payment"("status", "settledAt");

-- Backfill from order state. Legacy rows: gateway/Stripe init created
-- a Payment row before money arrived, completion created (or reused)
-- another; cash intent is a zero-amount CASH-INTENT marker. For a
-- COMPLETED order exactly one row is the settled money — the latest
-- positive row — earlier attempts stay INITIATED so day-end sums by
-- settledAt never double-count. settledAt = row createdAt (legacy
-- approximation; new settlements stamp the real time).
WITH ranked AS (
    SELECT p."id",
           ROW_NUMBER() OVER (
               PARTITION BY p."orderId"
               ORDER BY p."createdAt" DESC, p."id" DESC
           ) AS rn
    FROM "Payment" p
    JOIN "Order" o ON o."id" = p."orderId"
    WHERE o."paymentStatus" = 'COMPLETED'
      AND p."amount" > 0
      AND COALESCE(p."transactionId", '') NOT LIKE 'CASH-INTENT-%'
)
UPDATE "Payment" p
SET "status" = 'SETTLED',
    "settledAt" = COALESCE(p."settledAt", p."createdAt")
FROM ranked r
WHERE r."id" = p."id" AND r.rn = 1 AND p."status" = 'INITIATED';

-- Fully refunded orders: their settled row becomes REFUNDED.
UPDATE "Payment" p
SET "status" = 'REFUNDED'
FROM "Order" o
WHERE o."id" = p."orderId"
  AND o."paymentStatus" = 'REFUNDED'
  AND p."amount" > 0
  AND COALESCE(p."transactionId", '') NOT LIKE 'CASH-INTENT-%';
