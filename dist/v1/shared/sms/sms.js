"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.smsConfigured = void 0;
exports.sendSms = sendSms;
const common_1 = require("@nestjs/common");
const gateways_1 = require("../../modules/payments/gateways");
const logger = new common_1.Logger('SMS');
const ALPHA_URL = 'https://api.sms.net.bd/sendsms';
const smsConfigured = () => !!((0, gateways_1.envValue)('ALPHA_SMS_API_KEY') || (0, gateways_1.envValue)('SMS_WEBHOOK_URL'));
exports.smsConfigured = smsConfigured;
async function sendSms(phone, message) {
    const signal = AbortSignal.timeout(10_000);
    try {
        const key = (0, gateways_1.envValue)('ALPHA_SMS_API_KEY');
        if (key) {
            const sender = (0, gateways_1.envValue)('ALPHA_SMS_SENDER_ID');
            const res = await fetch(ALPHA_URL, {
                method: 'POST',
                body: new URLSearchParams({
                    api_key: key, msg: message, to: phone, ...(sender ? { sender_id: sender } : {}),
                }),
                signal,
            });
            const answer = await res.json().catch(() => ({}));
            if (res.ok && Number(answer.error) === 0)
                return true;
            logger.error(`Alpha SMS refused: ${answer.error ?? res.status} ${answer.msg ?? ''}`);
            return false;
        }
        const webhook = (0, gateways_1.envValue)('SMS_WEBHOOK_URL');
        if (!webhook)
            return false;
        const token = (0, gateways_1.envValue)('SMS_WEBHOOK_TOKEN');
        const res = await fetch(webhook, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ phone, message }),
            signal,
        });
        if (!res.ok)
            logger.error(`SMS webhook refused: ${res.status}`);
        return res.ok;
    }
    catch (err) {
        logger.error(`SMS not sent: ${err?.message ?? err}`);
        return false;
    }
}
//# sourceMappingURL=sms.js.map