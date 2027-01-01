/**
 * Single source of truth for file-retention windows (days).
 *
 * Policy: staging uploads 1d, customer originals 7d, processed/sheet/
 * thumbnail photos 30d, design + document outputs 90d, DB backups 30d.
 * Every consumer (nightly cleanup cron, DB path nullification, the
 * public GET /v1/config/retention contract) must read these constants
 * via `retentionDays()` / `retentionPolicy()` so the windows cannot
 * drift apart again (previously the DB nullifier hardcoded 30/90 while
 * the file deleter honoured env overrides).
 *
 * Env overrides keep their historical names. Invalid values fall back
 * to the default; 0 is honoured (delete on next cleanup run).
 */
export const RETENTION_DEFAULT_DAYS = {
  staging: 1,
  originals: 7,
  processed: 30,
  designs: 90,
  documents: 90,
  backups: 30,
} as const;

export type RetentionKey = keyof typeof RETENTION_DEFAULT_DAYS;

const RETENTION_ENV: Record<RetentionKey, string> = {
  staging: 'RETENTION_STAGING_DAYS',
  originals: 'RETENTION_ORIGINAL_DAYS',
  processed: 'RETENTION_PROCESSED_DAYS',
  designs: 'RETENTION_DESIGN_DAYS',
  documents: 'RETENTION_DOCUMENT_DAYS',
  backups: 'RETENTION_BACKUP_DAYS',
};

export function retentionDays(
  key: RetentionKey,
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = parseInt(env[RETENTION_ENV[key]] || '', 10);
  return Number.isFinite(raw) && raw >= 0 ? raw : RETENTION_DEFAULT_DAYS[key];
}

/** Public contract for GET /v1/config/retention (frontend privacy copy). */
export function retentionPolicy(env: NodeJS.ProcessEnv = process.env) {
  return {
    unit: 'days',
    stagingDays: retentionDays('staging', env),
    originalsDays: retentionDays('originals', env),
    processedDays: retentionDays('processed', env),
    // Sheets and thumbnails share the processed-photo window.
    sheetsDays: retentionDays('processed', env),
    thumbnailsDays: retentionDays('processed', env),
    designsDays: retentionDays('designs', env),
    documentsDays: retentionDays('documents', env),
    backupsDays: retentionDays('backups', env),
  };
}

export function retentionCutoff(
  key: RetentionKey,
  now: Date = new Date(),
  env: NodeJS.ProcessEnv = process.env,
): Date {
  return new Date(
    now.getTime() - retentionDays(key, env) * 24 * 60 * 60 * 1000,
  );
}

/** True once cleanup, or the customer's own request, has erased a job's details. */
export function detailsErased(
  details: unknown, createdAt: Date | string, key: RetentionKey,
): boolean {
  if ((details as any)?.erased === true) return true;
  return new Date(createdAt) < retentionCutoff(key) &&
    Object.keys((details as object) ?? {}).length === 0;
}

export const DETAILS_ERASED_MESSAGE =
  'এই কাজের লেখা তথ্য মুছে ফেলা হয়েছে। নতুন করে অর্ডার দিন।';

