-- Operator review: a flagged photo can be rejected outright instead of
-- approved for print. Idempotent like the NEEDS_REVIEW migration.
ALTER TYPE "PhotoJobStatus" ADD VALUE IF NOT EXISTS 'REJECTED';
