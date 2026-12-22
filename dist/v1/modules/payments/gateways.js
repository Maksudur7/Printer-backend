"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.gatewayConfig = gatewayConfig;
exports.notConfigured = notConfigured;
exports.amountCoversOrder = amountCoversOrder;
exports.sslcommerzInitPayload = sslcommerzInitPayload;
exports.bkashCreatePayload = bkashCreatePayload;
exports.parseGatewayCallback = parseGatewayCallback;
const money_1 = require("../../common/money");
const env = (k) => (process.env[k] || '').trim();
const truthy = (k) => ['true', '1', 'yes'].includes(env(k).toLowerCase());
function gatewayConfig(method) {
    if (method === 'SSLCOMMERZ') {
        const live = truthy('SSLCOMMERZ_IS_LIVE');
        const missing = ['SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASSWORD'].filter((k) => !env(k));
        return { method, configured: missing.length === 0, live, missing,
            baseUrl: live ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com' };
    }
    if (method === 'BKASH') {
        const live = truthy('BKASH_IS_LIVE');
        const missing = ['BKASH_APP_KEY', 'BKASH_APP_SECRET', 'BKASH_USERNAME', 'BKASH_PASSWORD'].filter((k) => !env(k));
        return { method, configured: missing.length === 0, live, missing,
            baseUrl: live ? 'https://tokenized.pay.bka.sh/v1.2.0-beta'
                : 'https://tokenized.sandbox.bka.sh/v1.2.0-beta' };
    }
    const live = truthy('NAGAD_IS_LIVE');
    const missing = ['NAGAD_MERCHANT_ID', 'NAGAD_PUBLIC_KEY', 'NAGAD_PRIVATE_KEY'].filter((k) => !env(k));
    return { method, configured: missing.length === 0, live, missing,
        baseUrl: live ? 'https://api.mynagad.com/api/dfs'
            : 'http://sandbox.mynagad.com:10080/remote-payment-gateway-1.0/api/dfs' };
}
function notConfigured(method) {
    const c = gatewayConfig(method);
    return { success: false, paymentUrl: null, url: null, paymentStatus: 'PENDING',
        message: `${method} is not configured (missing: ${c.missing.join(', ')}); order remains unpaid` };
}
function amountCoversOrder(paid, orderTotal) {
    return Number.isFinite(Number(paid)) && (0, money_1.moneyCovers)(paid, orderTotal);
}
function sslcommerzInitPayload(order, tranId, appUrl, frontendUrl) {
    return new URLSearchParams({
        store_id: env('SSLCOMMERZ_STORE_ID'),
        store_passwd: env('SSLCOMMERZ_STORE_PASSWORD'),
        total_amount: (0, money_1.moneyString)(order.totalAmount || 0),
        currency: 'BDT',
        tran_id: tranId,
        success_url: `${appUrl}/v1/payments/sslcommerz/success`,
        fail_url: `${frontendUrl}/checkout?orderId=${order.id}&status=failed`,
        cancel_url: `${frontendUrl}/checkout?orderId=${order.id}&status=cancelled`,
        ipn_url: `${appUrl}/v1/payments/sslcommerz/ipn`,
        product_category: 'printing',
        product_name: `Print order ${order.id.slice(0, 8)}`,
        cus_name: order.userPhone || 'Customer',
        cus_phone: order.userPhone || '01700000000',
        cus_email: order.userEmail || 'customer@smartprint.local',
        value_a: order.id,
    });
}
function bkashCreatePayload(order, appUrl) {
    return {
        mode: '0011',
        payerReference: order.userPhone || order.id.slice(0, 11),
        callbackURL: `${appUrl}/v1/payments/bkash/callback?orderId=${order.id}`,
        amount: (0, money_1.moneyString)(order.totalAmount || 0),
        currency: 'BDT',
        intent: 'sale',
        merchantInvoiceNumber: order.id,
    };
}
function parseGatewayCallback(method, body) {
    if (method === 'SSLCOMMERZ') {
        return { orderId: body?.value_a || null, transactionId: body?.tran_id || null,
            valId: body?.val_id || null, amount: (0, money_1.money)(body?.amount),
            status: String(body?.status || '').toUpperCase() };
    }
    if (method === 'BKASH') {
        return { orderId: body?.orderId || null, transactionId: body?.paymentID || body?.trxID || null,
            valId: body?.paymentID || null, amount: (0, money_1.money)(body?.amount),
            status: String(body?.status || '').toLowerCase() };
    }
    return { orderId: body?.order_id || body?.orderId || null,
        transactionId: body?.payment_ref_id || body?.issuer_payment_ref || null,
        valId: body?.payment_ref_id || null, amount: (0, money_1.money)(body?.amount),
        status: String(body?.status || '').toUpperCase() };
}
//# sourceMappingURL=gateways.js.map