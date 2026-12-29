"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sanitizeMonitoringFields = sanitizeMonitoringFields;
exports.emitAnalyticsEvent = emitAnalyticsEvent;
exports.emitErrorEvent = emitErrorEvent;
exports.emitFailureEvent = emitFailureEvent;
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
function sanitizeMonitoringFields(fields = {}) {
    const out = {};
    for (const [key, value] of Object.entries(fields)) {
        if (!ALLOWED_FIELDS.has(key))
            continue;
        if (value === null ||
            typeof value === 'string' ||
            typeof value === 'number' ||
            typeof value === 'boolean') {
            out[key] =
                typeof value === 'string' ? value.slice(0, 200) : value;
        }
    }
    return out;
}
async function postWebhook(url, payload) {
    try {
        await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(2000),
        });
    }
    catch {
    }
}
function emitAnalyticsEvent(type, fields = {}) {
    const url = (process.env.ANALYTICS_WEBHOOK_URL || '').trim();
    if (!url)
        return;
    void postWebhook(url, {
        type,
        at: new Date().toISOString(),
        ...sanitizeMonitoringFields(fields),
    });
}
function emitErrorEvent(type, fields = {}) {
    const url = (process.env.ERROR_WEBHOOK_URL || '').trim();
    if (!url)
        return;
    void postWebhook(url, {
        type,
        at: new Date().toISOString(),
        ...sanitizeMonitoringFields(fields),
    });
}
function emitFailureEvent(type, fields = {}) {
    emitAnalyticsEvent(type, fields);
    emitErrorEvent(type, fields);
}
//# sourceMappingURL=monitoring.js.map