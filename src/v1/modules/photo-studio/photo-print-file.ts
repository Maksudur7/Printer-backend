/**
 * The only file a photo order may print: the finished sheet of a job that
 * is not still being processed, flagged for review, rejected or failed.
 * Never the customer's upload. Every dispatch path asks here, so an order
 * paid early waits for the sheet (uploadStudioOutput then dispatches it).
 */
const PRINTABLE_STATUSES = ['READY', 'PRINTING', 'COMPLETED'];

export function photoPrintFile(
  job:
    | {
        status?: unknown;
        sheetImagePath?: string | null;
        processedImagePath?: string | null;
      }
    | null
    | undefined,
): string | null {
  if (!job || !PRINTABLE_STATUSES.includes(String(job.status))) return null;
  // processedImagePath alone only occurs on jobs synced from an offline
  // shop PC; an online upload is not READY until its sheet arrives.
  return job.sheetImagePath || job.processedImagePath || null;
}
