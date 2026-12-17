-- Agent/AI needs-review quality gate: flagged photos must not become
-- print-ready automatically. Idempotent like the wave-2 catch-up.
ALTER TYPE "PhotoJobStatus" ADD VALUE IF NOT EXISTS 'NEEDS_REVIEW';
