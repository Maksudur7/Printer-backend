"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RefundsService = exports.ACTIVE_REFUND_STATUSES = void 0;
exports.canTransitionRefund = canTransitionRefund;
exports.assertRefundTransition = assertRefundTransition;
exports.manualRefundReason = manualRefundReason;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const gateways_1 = require("./gateways");
const monitoring_1 = require("../../common/monitoring");
const money_1 = require("../../common/money");
exports.ACTIVE_REFUND_STATUSES = [
    'REQUESTED',
    'APPROVED',
    'PROCESSING',
    'MANUAL',
];
const TRANSITIONS = {
    REQUESTED: ['APPROVED', 'FAILED'],
    APPROVED: ['PROCESSING', 'MANUAL', 'FAILED'],
    PROCESSING: ['COMPLETED', 'FAILED', 'MANUAL'],
    MANUAL: ['COMPLETED', 'FAILED'],
    COMPLETED: [],
    FAILED: [],
};
function canTransitionRefund(from, to) {
    return (TRANSITIONS[from] || []).includes(to);
}
function assertRefundTransition(from, to) {
    if (!canTransitionRefund(from, to)) {
        throw new common_1.ConflictException({
            code: 'REFUND_INVALID_TRANSITION',
            message: `Refund cannot move from ${from} to ${to}`,
        });
    }
}
function manualRefundReason(method) {
    const m = String(method || '').toUpperCase();
    if (m === 'CASH') {
        return 'Cash payment: return cash at the counter, then manual-confirm.';
    }
    if (m === 'STRIPE') {
        return (0, gateways_1.stripeConfigured)()
            ? null
            : 'Stripe is not configured (STRIPE_SECRET_KEY missing): refund manually, then manual-confirm.';
    }
    if (['SSLCOMMERZ', 'BKASH', 'NAGAD'].includes(m)) {
        const cfg = (0, gateways_1.gatewayConfig)(m);
        if (!cfg.configured) {
            return `${m} is not configured (missing: ${cfg.missing.join(', ')}): refund manually via the gateway/merchant channel, then manual-confirm.`;
        }
        return `${m} refund API is not sandbox-verified yet: refund via the merchant portal, then manual-confirm.`;
    }
    return `Unknown payment method ${m || '(none)'}: refund manually, then manual-confirm.`;
}
let RefundsService = class RefundsService {
    prisma;
    stripeClient;
    constructor(prisma, stripeClient) {
        this.prisma = prisma;
        this.stripeClient = stripeClient;
    }
    delegate() {
        const d = this.prisma?.refundRequest;
        if (!d?.create) {
            throw new common_1.ServiceUnavailableException({
                code: 'REFUND_TABLE_UNAVAILABLE',
                retryable: false,
                message: 'Refund table is not migrated yet (run the idempotency/refund migration). No refund was recorded.',
            });
        }
        return d;
    }
    present(row) {
        return {
            id: row.id,
            orderId: row.orderId,
            paymentId: row.paymentId ?? null,
            amount: row.amount,
            method: row.method,
            status: row.status,
            reason: row.reason ?? null,
            note: row.note ?? null,
            gatewayRef: row.gatewayRef ?? null,
            requestedBy: row.requestedBy ?? null,
            approvedBy: row.approvedBy ?? null,
            completedAt: row.completedAt ?? null,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            manual: row.status === 'MANUAL',
        };
    }
    async create(input, adminId) {
        if (!input?.orderId)
            throw new common_1.BadRequestException('orderId is required');
        const order = await this.prisma.order.findUnique({
            where: { id: input.orderId },
            include: { payments: { orderBy: { createdAt: 'desc' } } },
        });
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        if (!['COMPLETED', 'PARTIAL'].includes(order.paymentStatus)) {
            throw new common_1.BadRequestException(`Order payment status is ${order.paymentStatus}; only a paid order can be refunded`);
        }
        const paid = (0, money_1.money)(order.paidAmount) > 0
            ? (0, money_1.money)(order.paidAmount)
            : (0, money_1.money)(order.totalAmount);
        const amount = input.amount === undefined || input.amount === null
            ? paid
            : (0, money_1.money)(input.amount);
        if (!Number.isFinite(amount) || amount <= 0 || (0, money_1.toPaisa)(amount) > (0, money_1.toPaisa)(paid) + 1) {
            throw new common_1.BadRequestException(`Refund amount must be greater than 0 and at most the paid amount (${paid})`);
        }
        const payment = (order.payments || []).find((p) => Number(p.amount) > 0 &&
            !String(p.transactionId || '').startsWith('CASH-INTENT-'));
        const delegate = this.delegate();
        const active = await delegate.findFirst({
            where: { orderId: order.id, status: { in: exports.ACTIVE_REFUND_STATUSES } },
        });
        if (active) {
            throw new common_1.ConflictException({
                code: 'REFUND_ALREADY_ACTIVE',
                refundId: active.id,
                message: 'An active refund already exists for this order',
            });
        }
        const row = await delegate.create({
            data: {
                orderId: order.id,
                paymentId: payment?.id ?? null,
                amount,
                method: payment?.method || 'CASH',
                status: 'REQUESTED',
                reason: input.reason ? String(input.reason).slice(0, 500) : null,
                requestedBy: adminId ?? null,
            },
        });
        (0, monitoring_1.emitAnalyticsEvent)('refund_requested', {
            orderId: order.id,
            refundId: row.id,
            method: row.method,
            amount,
            status: row.status,
        });
        return this.present(row);
    }
    async list(status) {
        const delegate = this.delegate();
        const rows = await delegate.findMany({
            where: status ? { status: String(status).toUpperCase() } : {},
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        return rows.map((r) => this.present(r));
    }
    async get(id) {
        const row = await this.delegate().findUnique({ where: { id } });
        if (!row)
            throw new common_1.NotFoundException('Refund not found');
        return this.present(row);
    }
    async transition(id, to, data = {}) {
        const delegate = this.delegate();
        const row = await delegate.findUnique({ where: { id } });
        if (!row)
            throw new common_1.NotFoundException('Refund not found');
        assertRefundTransition(row.status, to);
        const claimed = await delegate.updateMany({
            where: { id, status: row.status },
            data: { status: to, ...data },
        });
        if (!claimed.count) {
            throw new common_1.ConflictException({
                code: 'REFUND_INVALID_TRANSITION',
                message: 'Refund status changed concurrently; reload and retry',
            });
        }
        return delegate.findUnique({ where: { id } });
    }
    async approve(id, adminId) {
        const approved = await this.transition(id, 'APPROVED', {
            approvedBy: adminId ?? null,
        });
        return this.process(approved);
    }
    async process(row) {
        const manualReason = manualRefundReason(row.method);
        if (manualReason) {
            const manual = await this.transition(row.id, 'MANUAL', {
                note: manualReason,
            });
            (0, monitoring_1.emitAnalyticsEvent)('refund_manual', {
                orderId: row.orderId,
                refundId: row.id,
                method: row.method,
                amount: row.amount,
                status: 'MANUAL',
            });
            return this.present(manual);
        }
        const processing = await this.transition(row.id, 'PROCESSING');
        try {
            const gatewayRef = await this.gatewayRefund(processing);
            return this.complete(processing, gatewayRef, 'Gateway refund completed');
        }
        catch (err) {
            const failed = await this.transition(row.id, 'FAILED', {
                note: `Gateway refund failed: ${String(err?.message || err).slice(0, 300)}`,
            });
            (0, monitoring_1.emitAnalyticsEvent)('refund_failed', {
                orderId: row.orderId,
                refundId: row.id,
                method: row.method,
                amount: row.amount,
                status: 'FAILED',
            });
            return this.present(failed);
        }
    }
    async gatewayRefund(row) {
        if (String(row.method).toUpperCase() !== 'STRIPE') {
            throw new Error(`No verified refund adapter for ${row.method}`);
        }
        const stripe = this.stripeClient ||
            new (require('stripe'))((0, gateways_1.envValue)('STRIPE_SECRET_KEY'));
        const payment = row.paymentId
            ? await this.prisma.payment.findUnique({ where: { id: row.paymentId } })
            : null;
        const sessionId = payment?.transactionId;
        if (!sessionId)
            throw new Error('Original Stripe session not found');
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        const paymentIntent = typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent?.id;
        if (!paymentIntent)
            throw new Error('Stripe payment_intent not found');
        const refund = await stripe.refunds.create({
            payment_intent: paymentIntent,
            amount: (0, money_1.toPaisa)(row.amount),
        });
        if (!['succeeded', 'pending'].includes(String(refund.status))) {
            throw new Error(`Stripe refund status: ${refund.status}`);
        }
        return refund.id;
    }
    async manualConfirm(id, input, adminId) {
        if (input?.confirmed !== true) {
            throw new common_1.BadRequestException('confirmed=true is required: only confirm after the customer actually received the refund');
        }
        const delegate = this.delegate();
        const row = await delegate.findUnique({ where: { id } });
        if (!row)
            throw new common_1.NotFoundException('Refund not found');
        if (row.status !== 'MANUAL') {
            throw new common_1.ConflictException({
                code: 'REFUND_INVALID_TRANSITION',
                message: `Only a MANUAL refund can be manual-confirmed (current: ${row.status})`,
            });
        }
        const note = [
            input.note ? String(input.note).slice(0, 400) : 'Manual refund confirmed by admin',
            adminId ? `by ${adminId}` : '',
        ]
            .filter(Boolean)
            .join(' ');
        return this.complete(row, input.reference ? String(input.reference).slice(0, 200) : null, note);
    }
    async fail(id, note) {
        const row = await this.transition(id, 'FAILED', {
            note: note ? String(note).slice(0, 500) : 'Refund rejected/failed by admin',
        });
        return this.present(row);
    }
    async complete(row, gatewayRef, note) {
        const completed = await this.transition(row.id, 'COMPLETED', {
            gatewayRef,
            note,
            completedAt: new Date(),
        });
        const order = await this.prisma.order.findUnique({
            where: { id: row.orderId },
        });
        if (order) {
            const paid = (0, money_1.money)(order.paidAmount);
            const remaining = (0, money_1.subMoney)(paid, row.amount);
            await this.prisma.order.update({
                where: { id: order.id },
                data: (0, money_1.toPaisa)(remaining) <= 1
                    ? { paymentStatus: 'REFUNDED', paidAmount: 0 }
                    : { paidAmount: remaining },
            });
        }
        if (row.paymentId && order && (0, money_1.toPaisa)((0, money_1.subMoney)(order.paidAmount, row.amount)) <= 1) {
            await this.prisma.payment
                .updateMany?.({
                where: { id: row.paymentId, status: 'SETTLED' },
                data: { status: 'REFUNDED' },
            })
                ?.catch(() => null);
        }
        (0, monitoring_1.emitAnalyticsEvent)('refund_completed', {
            orderId: row.orderId,
            refundId: row.id,
            method: row.method,
            amount: row.amount,
            status: 'COMPLETED',
        });
        return this.present(completed);
    }
};
exports.RefundsService = RefundsService;
exports.RefundsService = RefundsService = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, Object])
], RefundsService);
//# sourceMappingURL=refunds.service.js.map