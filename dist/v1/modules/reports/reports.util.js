"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.round2 = exports.stuckOrders = exports.DHAKA_OFFSET_MS = void 0;
exports.dhakaToday = dhakaToday;
exports.dhakaDayRange = dhakaDayRange;
exports.dhakaMonthRange = dhakaMonthRange;
exports.summarizeDayEnd = summarizeDayEnd;
exports.mergeDayEnd = mergeDayEnd;
exports.estimateWaitMinutes = estimateWaitMinutes;
const money_1 = require("../../common/money");
exports.DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
function dhakaToday(now = new Date()) {
    return new Date(now.getTime() + exports.DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}
function dhakaDayRange(date) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '').trim());
    if (!m)
        throw new Error('date must be YYYY-MM-DD');
    const startUtc = Date.UTC(+m[1], +m[2] - 1, +m[3]) - exports.DHAKA_OFFSET_MS;
    const d = new Date(startUtc + exports.DHAKA_OFFSET_MS);
    if (d.getUTCFullYear() !== +m[1] ||
        d.getUTCMonth() !== +m[2] - 1 ||
        d.getUTCDate() !== +m[3]) {
        throw new Error('date must be a real calendar date (YYYY-MM-DD)');
    }
    return {
        start: new Date(startUtc),
        end: new Date(startUtc + 24 * 3600 * 1000),
    };
}
function dhakaMonthRange(month) {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
    if (!m)
        throw new Error('month must be YYYY-MM');
    return {
        start: new Date(Date.UTC(+m[1], +m[2] - 1, 1) - exports.DHAKA_OFFSET_MS),
        end: new Date(Date.UTC(+m[1], +m[2], 1) - exports.DHAKA_OFFSET_MS),
    };
}
const stuckOrders = (now = Date.now()) => ({
    paymentStatus: 'COMPLETED',
    OR: [
        { printStatus: 'FAILED' },
        { printStatus: { in: ['QUEUED', 'PRINTING'] }, updatedAt: { lt: new Date(now - 3_600_000) } },
    ],
});
exports.stuckOrders = stuckOrders;
const round2 = (n) => (0, money_1.money)(n);
exports.round2 = round2;
function summarizeDayEnd(payments, commissionRate, kioskId) {
    const byMethod = {};
    const byService = {};
    const orderIds = new Set();
    let cashPaisa = 0;
    let gatewayPaisa = 0;
    const byRate = new Map();
    for (const p of payments) {
        const paisa = (0, money_1.toPaisa)(p.amount);
        byMethod[p.method] = (0, money_1.addMoney)(byMethod[p.method] || 0, p.amount);
        if (p.serviceType) {
            byService[p.serviceType] = (0, money_1.addMoney)(byService[p.serviceType] || 0, p.amount);
        }
        orderIds.add(p.orderId);
        const rate = (0, money_1.money)(p.commissionRate ?? commissionRate);
        byRate.set(rate, [...(byRate.get(rate) ?? []), p.amount]);
        if (p.method === 'CASH')
            cashPaisa += paisa;
        else
            gatewayPaisa += paisa;
    }
    const gross = (0, money_1.fromPaisa)(cashPaisa + gatewayPaisa);
    const commission = (0, money_1.addMoney)(...[...byRate].map(([rate, amounts]) => (0, money_1.percentOf)((0, money_1.addMoney)(...amounts), rate)));
    const net = (0, money_1.subMoney)(commission, (0, money_1.fromPaisa)(gatewayPaisa));
    return {
        kioskId,
        commissionRate: (0, money_1.money)(commissionRate),
        ordersPaid: orderIds.size,
        paymentsCount: payments.length,
        cashOrders: payments.filter((p) => p.method === 'CASH').length,
        gatewayOrders: payments.filter((p) => p.method !== 'CASH').length,
        cashCollected: (0, money_1.fromPaisa)(cashPaisa),
        gatewayCollected: (0, money_1.fromPaisa)(gatewayPaisa),
        grossCollected: gross,
        byMethod,
        byService,
        commissionAmount: commission,
        shopShare: (0, money_1.subMoney)(gross, commission),
        netSettlement: net,
        shopDue: Math.max(0, net),
        platformDueToShop: Math.max(0, -net),
    };
}
function mergeDayEnd(rows) {
    const sum = (k) => (0, money_1.addMoney)(...rows.map((r) => r[k] || 0));
    const byMethod = {};
    const byService = {};
    for (const r of rows) {
        for (const [k, v] of Object.entries(r.byMethod))
            byMethod[k] = (0, money_1.addMoney)(byMethod[k] || 0, v);
        for (const [k, v] of Object.entries(r.byService))
            byService[k] = (0, money_1.addMoney)(byService[k] || 0, v);
    }
    const net = sum('netSettlement');
    return {
        kioskId: null,
        commissionRate: rows.length === 1 ? rows[0].commissionRate : null,
        ordersPaid: rows.reduce((a, r) => a + r.ordersPaid, 0),
        paymentsCount: rows.reduce((a, r) => a + r.paymentsCount, 0),
        cashOrders: rows.reduce((a, r) => a + r.cashOrders, 0),
        gatewayOrders: rows.reduce((a, r) => a + r.gatewayOrders, 0),
        cashCollected: sum('cashCollected'),
        gatewayCollected: sum('gatewayCollected'),
        grossCollected: sum('grossCollected'),
        byMethod,
        byService,
        commissionAmount: sum('commissionAmount'),
        shopShare: sum('shopShare'),
        netSettlement: net,
        shopDue: sum('shopDue'),
        platformDueToShop: sum('platformDueToShop'),
    };
}
function estimateWaitMinutes(jobsAhead, pagesAhead) {
    if (jobsAhead <= 0 && pagesAhead <= 0)
        return 1;
    return Math.max(1, Math.ceil(jobsAhead * 1 + pagesAhead * 0.25));
}
//# sourceMappingURL=reports.util.js.map