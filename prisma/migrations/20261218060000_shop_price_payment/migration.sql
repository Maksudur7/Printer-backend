-- Per-shop price overrides + payment methods + agent software version.
-- Idempotent: safe to re-run / apply on a DB that already has some columns.
-- NULL priceOverrides = global Config prices; NULL paymentMethods = all
-- methods (CASH, BKASH, NAGAD, CARD) enabled.

ALTER TABLE "Kiosk" ADD COLUMN IF NOT EXISTS "priceOverrides" JSONB;
ALTER TABLE "Kiosk" ADD COLUMN IF NOT EXISTS "paymentMethods" JSONB;
ALTER TABLE "Kiosk" ADD COLUMN IF NOT EXISTS "softwareVersion" TEXT;

-- Admin locks: whole-shop lock, per-feature lock list, and locks on
-- the shop editing its own prices / payment methods (admin exempt).
ALTER TABLE "Kiosk" ADD COLUMN IF NOT EXISTS "shopLocked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Kiosk" ADD COLUMN IF NOT EXISTS "lockedFeatures" JSONB;
ALTER TABLE "Kiosk" ADD COLUMN IF NOT EXISTS "priceEditLocked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Kiosk" ADD COLUMN IF NOT EXISTS "paymentEditLocked" BOOLEAN NOT NULL DEFAULT false;

-- Printer routing (admin role/default) + agent-reported live state.
ALTER TABLE "Printer" ADD COLUMN IF NOT EXISTS "role" TEXT;
ALTER TABLE "Printer" ADD COLUMN IF NOT EXISTS "isDefault" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Printer" ADD COLUMN IF NOT EXISTS "status" TEXT;
ALTER TABLE "Printer" ADD COLUMN IF NOT EXISTS "paperSizes" JSONB;
ALTER TABLE "Printer" ADD COLUMN IF NOT EXISTS "queueCount" INTEGER;
ALTER TABLE "Printer" ADD COLUMN IF NOT EXISTS "agentDefault" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Printer" ADD COLUMN IF NOT EXISTS "lastSeenAt" TIMESTAMP(3);
ALTER TABLE "Printer" ADD COLUMN IF NOT EXISTS "capabilities" JSONB;
