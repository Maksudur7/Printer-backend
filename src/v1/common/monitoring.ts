/**
 * Privacy-safe analytics / error monitoring hooks.
 *
 * Optional env:
 *   ANALYTICS_WEBHOOK_URL — POST { type, at, ...fields } for funnel
 *     events (order_created, order_failed, payment_initiated,
 *     payment_completed, payment_failed, refund_*).
 *   ERROR_WEBHOOK_URL — POST { type:'server_error', at, ... } for
 *     5xx / payment & order failures.
 * Unset = complete no-op. Fire-and-forget with a short timeout; a
 * broken webhook must never break ordering or payment.
 *
 * Privacy: only an allowlist of non-PII fields is ever sent. Phone,
 * email, name, token, file name/path, PIN, address and free-form
 * payloads are stripped even if a caller passes them.
 */

const ALLOWED_FIELDS = new Set([
  'orderId',
  'kioskId',
  'serviceType',
  'method',
  'amount',
  'currency',
  'status',
  'code',
  'route',
  'httpStatus',
  'refundId',
  'duplicate',
]);

export type MonitoringFields = Record<string, unknown>;

export function sanitizeMonitoringFields(
  fields: MonitoringFields = {},
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (!ALLOWED_FIELDS.has(key)) continue;
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      out[key] =
        typeof value === 'string' ? value.slice(0, 200) : value;
    }
  }
  return out;
}

async function postWebhook(url: string, payload: unknown): Promise<void> {
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    // Monitoring must never affect the request path.
  }
}

/** Funnel event -> ANALYTICS_WEBHOOK_URL (no-op when unset). */
export function emitAnalyticsEvent(
  type: string,
  fields: MonitoringFields = {},
): void {
  const url = (process.env.ANALYTICS_WEBHOOK_URL || '').trim();
  if (!url) return;
  void postWebhook(url, {
    type,
    at: new Date().toISOString(),
    ...sanitizeMonitoringFields(fields),
  });
}

/** Error event -> ERROR_WEBHOOK_URL (no-op when unset). */
export function emitErrorEvent(
  type: string,
  fields: MonitoringFields = {},
): void {
  const url = (process.env.ERROR_WEBHOOK_URL || '').trim();
  if (!url) return;
  void postWebhook(url, {
    type,
    at: new Date().toISOString(),
    ...sanitizeMonitoringFields(fields),
  });
}

/** Payment/order failure: analytics funnel + error hook. */
export function emitFailureEvent(
  type: 'payment_failed' | 'order_failed',
  fields: MonitoringFields = {},
): void {
  emitAnalyticsEvent(type, fields);
  emitErrorEvent(type, fields);
}
