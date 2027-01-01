"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_RATE_PER_MINUTE = exports.CUSTOMER_STEP = exports.DEFAULT_AI_RATE_PER_MINUTE = void 0;
exports.trustProxySetting = trustProxySetting;
exports.aiRatePerMinute = aiRatePerMinute;
exports.ratePerMinute = ratePerMinute;
function trustProxySetting(raw) {
    const value = (raw || '').trim();
    if (!value || value.toLowerCase() === 'false')
        return false;
    if (/^\d+$/.test(value))
        return Number(value) || false;
    if (value.toLowerCase() === 'true')
        return false;
    return value;
}
exports.DEFAULT_AI_RATE_PER_MINUTE = 30;
function aiRatePerMinute(env = process.env) {
    const n = Number(env.AI_RATE_LIMIT_PER_MINUTE);
    return Number.isInteger(n) && n > 0 ? n : exports.DEFAULT_AI_RATE_PER_MINUTE;
}
exports.CUSTOMER_STEP = { default: { limit: 60, ttl: 60_000 } };
exports.DEFAULT_RATE_PER_MINUTE = 600;
function ratePerMinute(env = process.env) {
    const n = Number(env.RATE_LIMIT_PER_MINUTE);
    return Number.isInteger(n) && n > 0 ? n : exports.DEFAULT_RATE_PER_MINUTE;
}
//# sourceMappingURL=client-ip.js.map