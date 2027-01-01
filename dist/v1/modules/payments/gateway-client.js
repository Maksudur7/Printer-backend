"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GatewayUnreachable = void 0;
exports.forgetBkashSession = forgetBkashSession;
exports.bkashPost = bkashPost;
exports.queryBkash = queryBkash;
exports.executeBkash = executeBkash;
exports.validateSslcommerz = validateSslcommerz;
exports.findSslcommerzPayment = findSslcommerzPayment;
const common_1 = require("@nestjs/common");
const gateways_1 = require("./gateways");
class GatewayUnreachable extends common_1.ServiceUnavailableException {
    constructor(name) {
        super({ code: 'PAYMENT_UNCONFIRMED', retryable: true,
            message: `${name} did not answer; the payment is still being checked` });
    }
}
exports.GatewayUnreachable = GatewayUnreachable;
async function readJson(name, url, init, ms) {
    try {
        const res = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
        return (await res.json()) ?? {};
    }
    catch {
        throw new GatewayUnreachable(name);
    }
}
let bkashSession = null;
function forgetBkashSession() {
    bkashSession = null;
}
async function bkashToken() {
    const { baseUrl } = (0, gateways_1.gatewayConfig)('BKASH');
    const key = `${baseUrl}|${(0, gateways_1.envValue)('BKASH_APP_KEY')}`;
    if (bkashSession?.key === key && bkashSession.until > Date.now())
        return bkashSession.token;
    const data = await readJson('bKash', `${baseUrl}/tokenized/checkout/token/grant`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json', Accept: 'application/json',
            username: (0, gateways_1.envValue)('BKASH_USERNAME'), password: (0, gateways_1.envValue)('BKASH_PASSWORD'),
        },
        body: JSON.stringify({
            app_key: (0, gateways_1.envValue)('BKASH_APP_KEY'), app_secret: (0, gateways_1.envValue)('BKASH_APP_SECRET'),
        }),
    }, 15_000);
    if (!data.id_token) {
        throw new common_1.BadRequestException(`bKash token grant failed: ${data.statusMessage || 'no token'}`);
    }
    const seconds = Math.min(Number(data.expires_in) || 0, 3600) - 300;
    bkashSession = seconds > 0
        ? { key, token: data.id_token, until: Date.now() + seconds * 1000 }
        : null;
    return data.id_token;
}
async function bkashPost(path, body, ms = 30_000) {
    const call = async () => readJson('bKash', `${(0, gateways_1.gatewayConfig)('BKASH').baseUrl}/tokenized/checkout/${path}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json', Accept: 'application/json',
            Authorization: await bkashToken(), 'X-APP-Key': (0, gateways_1.envValue)('BKASH_APP_KEY'),
        },
        body: JSON.stringify(body),
    }, ms);
    const data = await call();
    if (bkashSession && !data.statusCode && !data.transactionStatus && !data.bkashURL) {
        forgetBkashSession();
        return call();
    }
    return data;
}
function readBkash(data) {
    if (String(data?.transactionStatus || '').toLowerCase() !== 'completed')
        return null;
    if (data.currency && String(data.currency).toUpperCase() !== 'BDT') {
        throw new common_1.BadRequestException('bKash currency mismatch');
    }
    return {
        orderId: data.merchantInvoiceNumber || data.merchantInvoice || null,
        transactionId: data.trxID || null,
        amount: parseFloat(data.amount),
    };
}
async function queryBkash(paymentID) {
    return readBkash(await bkashPost('payment/status', { paymentID }));
}
async function executeBkash(paymentID) {
    let reason = '';
    try {
        const data = await bkashPost('execute', { paymentID });
        const done = readBkash(data);
        if (done)
            return done;
        reason = data.statusMessage || data.transactionStatus || '';
    }
    catch (err) {
        if (!(err instanceof GatewayUnreachable))
            throw err;
    }
    const found = await queryBkash(paymentID);
    if (found)
        return found;
    throw new common_1.BadRequestException(`bKash execute failed: ${reason || 'not completed'}`);
}
function sslcommerzUrl(page, query) {
    const q = new URLSearchParams({
        ...query, store_id: (0, gateways_1.envValue)('SSLCOMMERZ_STORE_ID'),
        store_passwd: (0, gateways_1.envValue)('SSLCOMMERZ_STORE_PASSWORD'), v: '1', format: 'json',
    });
    return `${(0, gateways_1.gatewayConfig)('SSLCOMMERZ').baseUrl}/validator/api/${page}?${q}`;
}
async function validateSslcommerz(valId) {
    const v = await readJson('SSLCommerz', sslcommerzUrl('validationserverAPI.php', { val_id: valId }), {}, 15_000);
    if (!['VALID', 'VALIDATED'].includes(String(v.status || '').toUpperCase())) {
        throw new common_1.BadRequestException('SSLCommerz validation failed');
    }
    if (v.currency && String(v.currency).toUpperCase() !== 'BDT') {
        throw new common_1.BadRequestException('SSLCommerz currency mismatch');
    }
    return {
        orderId: v.value_a || null, transactionId: v.tran_id || null,
        amount: parseFloat(v.amount),
    };
}
async function findSslcommerzPayment(tranId) {
    const data = await readJson('SSLCommerz', sslcommerzUrl('merchantTransIDvalidationAPI.php', { tran_id: tranId }), {}, 15_000);
    const list = Array.isArray(data.element) ? data.element : [];
    return list.find((e) => e?.val_id &&
        ['VALID', 'VALIDATED'].includes(String(e.status || '').toUpperCase()))?.val_id ?? null;
}
//# sourceMappingURL=gateway-client.js.map