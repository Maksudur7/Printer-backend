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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var PaymentsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PaymentsService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const stripe_1 = __importDefault(require("stripe"));
const print_gateway_1 = require("../print-gateway/print.gateway");
const storage_service_1 = require("../../shared/storage/storage.service");
const design_pricing_1 = require("../design-studio/design-pricing");
const photo_print_file_1 = require("../photo-studio/photo-print-file");
const retention_1 = require("../../common/retention");
const gateways_1 = require("./gateways");
const gateway_client_1 = require("./gateway-client");
const shop_config_1 = require("../config/shop-config");
const monitoring_1 = require("../../common/monitoring");
const money_1 = require("../../common/money");
const TAKEN = Symbol('taken');
const UNPAID = ['PENDING', 'PARTIAL', 'FAILED'];
let PaymentsService = PaymentsService_1 = class PaymentsService {
    prisma;
    printGateway;
    storage;
    stripe;
    rechecking = false;
    logger = new common_1.Logger(PaymentsService_1.name);
    appUrl = (process.env.APP_URL || 'http://localhost:5000').trim().replace(/\/$/, '');
    frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim().replace(/\/$/, '');
    constructor(prisma, printGateway, storage) {
        this.prisma = prisma;
        this.printGateway = printGateway;
        this.storage = storage;
        if ((0, gateways_1.stripeConfigured)()) {
            this.stripe = new stripe_1.default((0, gateways_1.envValue)('STRIPE_SECRET_KEY'), {
                apiVersion: '2025-01-27',
            });
        }
    }
    async resolveFileUrl(order) {
        if (order.fileUrl && !String(order.fileUrl).includes('/uploads/')) {
            return order.fileUrl;
        }
        let rel = order.filePath;
        if (!rel && order.serviceType === 'DESIGN_STUDIO') {
            const job = await this.prisma.designJob.findUnique({ where: { orderId: order.id } });
            rel = job?.printFilePath || null;
        }
        if (!rel && order.serviceType === 'DOCUMENT_SERVICE') {
            const job = await this.prisma.documentJob.findUnique({ where: { orderId: order.id } });
            rel = job?.outputFilePath || null;
        }
        if (!rel && order.serviceType === 'TEMPLATE_STUDIO') {
            const job = await this.prisma.templateJob
                ?.findUnique({ where: { orderId: order.id } }).catch(() => null);
            rel = job?.outputFilePath || null;
        }
        if (!rel)
            return null;
        const clean = String(rel).replace(/\\/g, '/')
            .replace(/^.*\/uploads\//, '').replace(/^\.?\/?uploads\//, '');
        if (this.storage)
            return this.storage.getSignedUrl(clean, 6 * 3600, order.kioskId);
        const appUrl = (process.env.BACKEND_URL || process.env.APP_URL || 'http://localhost:5000').replace(/\/$/, '');
        return `${appUrl}/uploads/${clean}`;
    }
    async dispatchPrint(order) {
        if (order.serviceType === 'PHOTO_STUDIO') {
            const job = await this.prisma.photoJob
                .findUnique({ where: { orderId: order.id } })
                .catch(() => null);
            const file = (0, photo_print_file_1.photoPrintFile)(job);
            if (!file)
                return false;
            order = { ...order, filePath: file, fileUrl: null };
        }
        const kiosk = await this.prisma.kiosk.findUnique({
            where: { deviceId: order.kioskId },
            include: { printers: { where: { isActive: true } } },
        });
        const printerRole = order.serviceType === 'PHOTO_STUDIO'
            ? 'photo'
            : order.serviceType === 'DOCUMENT_SERVICE'
                ? 'document'
                : order.serviceType === 'TEMPLATE_STUDIO'
                    ? 'template'
                    : order.serviceType === 'DESIGN_STUDIO'
                        ? 'design'
                        : order.serviceType === 'GENERAL_PRINT'
                            ? 'upload'
                            : order.isColor
                                ? 'color'
                                : 'bw';
        const selectedPrinter = (0, shop_config_1.selectPrinterForRole)(kiosk?.printers, printerRole, order.isColor);
        try {
            await this.prisma.printJob?.create({ data: {
                    orderId: order.id, kioskId: order.kioskId, status: 'QUEUED',
                    payload: { fileName: order.fileName, copyCount: order.copyCount, paperSize: order.paperSize },
                } });
        }
        catch { }
        const fileUrl = await this.resolveFileUrl(order);
        if (!fileUrl && order.serviceType === 'TEMPLATE_STUDIO') {
            return this.printGateway.dispatchTemplateRenderByOrder(order.id);
        }
        if (!fileUrl && ['DESIGN_STUDIO', 'DOCUMENT_SERVICE', 'PHOTO_STUDIO']
            .includes(order.serviceType)) {
            return false;
        }
        let printCopies = order.copyCount;
        let printPaper = order.paperSize || 'A4';
        if (order.serviceType === 'DESIGN_STUDIO' || order.serviceType === 'REPRINT') {
            const job = order.serviceType === 'DESIGN_STUDIO'
                ? await this.prisma.designJob.findFirst({
                    where: { orderId: order.id },
                }).catch(() => null)
                : order.filePath
                    ? await this.prisma.designJob.findFirst({
                        where: { printFilePath: order.filePath },
                    }).catch(() => null)
                    : null;
            if (job) {
                printCopies = (0, design_pricing_1.designSheets)(job.serviceType, order.copyCount);
                printPaper = job.paperSize || printPaper;
            }
        }
        return this.printGateway.sendPrintJob(order.kioskId, {
            orderId: order.id,
            orderNumber: order.orderNumber,
            fileUrl,
            filePath: order.filePath || null,
            fileName: order.fileName,
            pageCount: order.pageCount,
            copyCount: printCopies,
            isColor: order.isColor,
            isDuplex: order.isDuplex,
            orientation: order.orientation,
            paperSize: printPaper,
            fitMode: order.fitMode || 'fit',
            targetPrinter: selectedPrinter?.windowsName || null,
            totalAmount: (0, money_1.money)(order.totalAmount),
        });
    }
    async assertShopPaymentMethod(order, method) {
        let kiosk;
        try {
            kiosk = await this.prisma.kiosk.findUnique({
                where: { deviceId: order.kioskId },
                select: { paymentMethods: true, shopLocked: true, lockedFeatures: true, deletedAt: true },
            });
        }
        catch {
            throw (0, shop_config_1.configUnavailable)();
        }
        if (!kiosk)
            throw (0, shop_config_1.configUnavailable)();
        (0, shop_config_1.assertShopNotLocked)((0, shop_config_1.parseShopLocks)(kiosk));
        (0, shop_config_1.assertPaymentMethodEnabled)(kiosk.paymentMethods, method);
    }
    async initPayment(orderId, method) {
        const order = await this.prisma.order.findUnique({ where: { id: orderId } });
        if (!order) {
            throw new common_1.NotFoundException('Order not found');
        }
        if (order.paymentStatus === 'COMPLETED') {
            throw new common_1.BadRequestException('Order is already paid');
        }
        if (order.paymentStatus === 'REFUNDED') {
            throw new common_1.BadRequestException('Order was refunded; create a new order');
        }
        if (!((0, money_1.toPaisa)(order.totalAmount) > 0)) {
            throw new common_1.BadRequestException('Order total must be greater than 0');
        }
        const requestedMethod = (method || 'STRIPE').toUpperCase();
        let selectedMethod = requestedMethod === 'CARD' ? 'STRIPE' : requestedMethod;
        if (selectedMethod === 'SSLCOMMERZ' &&
            !(0, gateways_1.gatewayConfig)('SSLCOMMERZ').configured &&
            (0, gateways_1.stripeConfigured)()) {
            selectedMethod = 'STRIPE';
        }
        await this.assertShopPaymentMethod(order, selectedMethod);
        if (['SSLCOMMERZ', 'BKASH', 'NAGAD'].includes(selectedMethod)) {
            return this.initGatewayPayment(order, selectedMethod);
        }
        if (!(0, gateways_1.stripeConfigured)() || selectedMethod !== 'STRIPE') {
            this.logger.warn(`Payment method ${selectedMethod} is not available`);
            return {
                message: gateways_1.METHOD_UNAVAILABLE_MESSAGE,
                paymentUrl: null, url: null, success: false, paymentStatus: 'PENDING',
            };
        }
        try {
            const session = await this.stripe.checkout.sessions.create({
                payment_method_types: ['card'],
                line_items: [
                    {
                        price_data: {
                            currency: 'bdt',
                            product_data: {
                                name: `Printing Service - Order #${order.id.slice(0, 8)}`,
                                description: `File: ${order.fileName}, Pages: ${order.pageCount}`,
                            },
                            unit_amount: (0, money_1.toPaisa)(order.totalAmount),
                        },
                        quantity: 1,
                    },
                ],
                mode: 'payment',
                success_url: `${this.appUrl}/v1/payments/success?session_id={CHECKOUT_SESSION_ID}&orderId=${orderId}`,
                cancel_url: `${this.frontendUrl}/checkout?orderId=${orderId}&status=cancelled`,
                metadata: {
                    orderId: orderId,
                },
            });
            await this.prisma.payment.create({
                data: {
                    orderId: order.id,
                    amount: (0, money_1.money)(order.totalAmount),
                    method: 'STRIPE',
                    status: 'INITIATED',
                    transactionId: session.id,
                },
            });
            return {
                url: session.url,
                paymentUrl: session.url,
                message: 'Payment session created',
                success: true,
            };
        }
        catch (error) {
            this.logger.error(`Stripe checkout failed: ${error.message}`);
            throw new common_1.BadRequestException(gateways_1.METHOD_UNAVAILABLE_MESSAGE);
        }
    }
    async initGatewayPayment(order, method) {
        const cfg = (0, gateways_1.gatewayConfig)(method);
        if (!cfg.configured)
            return (0, gateways_1.notConfigured)(method);
        const appUrl = (process.env.BACKEND_URL || this.appUrl).replace(/\/$/, '');
        try {
            if (method === 'SSLCOMMERZ') {
                const tranId = `SP-${Date.now()}-${order.id.slice(0, 8)}`;
                const res = await fetch(`${cfg.baseUrl}/gwprocess/v4/api.php`, {
                    method: 'POST', body: (0, gateways_1.sslcommerzInitPayload)(order, tranId, appUrl), signal: AbortSignal.timeout(15000),
                });
                const data = await res.json().catch(() => ({}));
                if (!data.GatewayPageURL)
                    throw new common_1.BadRequestException(`SSLCommerz init failed: ${data.failedreason || res.status}`);
                await this.prisma.payment.create({ data: { orderId: order.id, amount: (0, money_1.money)(order.totalAmount), method, status: 'INITIATED', transactionId: tranId } }).catch(() => null);
                return { success: true, url: data.GatewayPageURL, paymentUrl: data.GatewayPageURL, transactionId: tranId };
            }
            if (method === 'BKASH') {
                const data = await (0, gateway_client_1.bkashPost)('create', (0, gateways_1.bkashCreatePayload)(order, appUrl), 15_000);
                if (!data.bkashURL)
                    throw new common_1.BadRequestException(`bKash create failed: ${data.statusMessage || 'no address'}`);
                await this.prisma.payment.create({ data: { orderId: order.id, amount: (0, money_1.money)(order.totalAmount), method, status: 'INITIATED', transactionId: data.paymentID } }).catch(() => null);
                return { success: true, url: data.bkashURL, paymentUrl: data.bkashURL, transactionId: data.paymentID };
            }
            this.logger.warn('NAGAD payment start is not implemented');
            return { success: false, paymentUrl: null, url: null, paymentStatus: 'PENDING',
                message: gateways_1.METHOD_UNAVAILABLE_MESSAGE };
        }
        catch (error) {
            this.logger.error(`${method} payment start failed: ${error.message}`);
            throw new common_1.BadRequestException(gateways_1.METHOD_UNAVAILABLE_MESSAGE);
        }
    }
    async completeGatewayPayment(method, body) {
        try {
            const result = await this.completeGatewayPaymentInternal(method, body);
            if (!result?.duplicate) {
                (0, monitoring_1.emitAnalyticsEvent)('payment_completed', {
                    orderId: result?.orderId, method, status: 'COMPLETED',
                });
            }
            return result;
        }
        catch (err) {
            (0, monitoring_1.emitFailureEvent)('payment_failed', {
                method,
                code: err?.response?.code || err?.code,
                httpStatus: err?.status,
                status: 'FAILED',
            });
            throw err;
        }
    }
    async orderOfSession(sessionId) {
        if (!sessionId)
            return null;
        const row = await this.prisma.payment
            .findUnique({ where: { transactionId: sessionId } }).catch(() => null);
        return row?.orderId ?? null;
    }
    async completeGatewayPaymentInternal(method, body) {
        const parsed = (0, gateways_1.parseGatewayCallback)(method, body);
        if (method === 'NAGAD') {
            throw new common_1.BadRequestException('NAGAD completion is not verified yet; order remains unpaid');
        }
        if (!parsed.valId) {
            throw new common_1.BadRequestException(method === 'BKASH' ? 'Missing bKash paymentID' : 'Missing val_id');
        }
        if (!(0, gateways_1.gatewayConfig)(method).configured) {
            (0, gateways_1.notConfigured)(method);
            throw new common_1.BadRequestException(gateways_1.METHOD_UNAVAILABLE_MESSAGE);
        }
        let paid;
        let bound;
        if (method === 'SSLCOMMERZ') {
            paid = await (0, gateway_client_1.validateSslcommerz)(parsed.valId);
            if (parsed.transactionId && paid.transactionId &&
                String(paid.transactionId) !== String(parsed.transactionId)) {
                throw new common_1.BadRequestException('SSLCommerz transaction mismatch');
            }
            bound = paid.orderId ?? await this.orderOfSession(paid.transactionId);
        }
        else {
            const session = await this.orderOfSession(parsed.valId);
            if (session) {
                const known = await this.prisma.order.findUnique({ where: { id: session } });
                if (known?.paymentStatus === 'COMPLETED' &&
                    (!parsed.orderId || parsed.orderId === session)) {
                    return { message: 'Already processed', orderId: session, duplicate: true };
                }
            }
            paid = body?.alreadyTaken === TAKEN
                ? body.verified
                : await (0, gateway_client_1.executeBkash)(parsed.valId);
            bound = paid.orderId ?? session;
        }
        if (!bound)
            throw new common_1.BadRequestException(`${method} order reference missing`);
        if (parsed.orderId && String(parsed.orderId) !== String(bound)) {
            throw new common_1.BadRequestException(`${method} order reference mismatch`);
        }
        const orderId = String(bound);
        const amount = paid.amount;
        const transactionId = paid.transactionId || parsed.transactionId;
        const order = await this.prisma.order.findUnique({ where: { id: orderId } });
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        if (order.paymentStatus === 'COMPLETED') {
            return { message: 'Already processed (duplicate webhook ignored)', orderId, duplicate: true };
        }
        if (order.paymentStatus === 'REFUNDED') {
            throw new common_1.ConflictException('Order was refunded; a repeated callback cannot pay it again');
        }
        if (!(0, gateways_1.amountCoversOrder)(amount, order.totalAmount || 0)) {
            throw new common_1.BadRequestException(`Amount mismatch: paid ${amount}, order total ${String(order.totalAmount)}`);
        }
        const txnId = transactionId || `${method}-${Date.now()}`;
        const rate = await this.commissionRate(order.kioskId);
        try {
            await this.prisma.payment.create({ data: { orderId, amount: (0, money_1.money)(amount), method, status: 'SETTLED', settledAt: new Date(), commissionRate: rate, transactionId: txnId } });
        }
        catch (err) {
            const existing = await this.prisma.payment.findUnique({
                where: { transactionId: txnId },
            }).catch(() => null);
            if (!existing || existing.orderId !== orderId)
                throw err;
            const fresh = await this.prisma.order.findUnique({ where: { id: orderId } });
            if (fresh?.paymentStatus === 'COMPLETED')
                return { message: 'Already processed', orderId, duplicate: true };
            await this.prisma.payment.updateMany({
                where: { id: existing.id, status: 'INITIATED' },
                data: { status: 'SETTLED', settledAt: new Date(), amount: (0, money_1.money)(amount), commissionRate: rate },
            }).catch(() => null);
        }
        const claimed = await this.prisma.order.updateMany({
            where: { id: orderId, paymentStatus: { in: UNPAID } },
            data: { paymentStatus: 'COMPLETED', printStatus: 'QUEUED', paidAmount: (0, money_1.money)(amount) },
        });
        if (claimed.count === 0) {
            return { message: 'Already processed (duplicate webhook ignored)', orderId, duplicate: true };
        }
        const updated = await this.prisma.order.findUnique({ where: { id: orderId } });
        const dispatched = await this.dispatchPrint(updated);
        return { message: 'Payment successful', orderId, dispatched };
    }
    async commissionRate(kioskId) {
        if (!kioskId)
            return null;
        const kiosk = await this.prisma.kiosk
            .findUnique({ where: { deviceId: kioskId } }).catch(() => null);
        return kiosk?.commissionRate ?? null;
    }
    async recheckOpenPayments(now = Date.now()) {
        const methods = ['SSLCOMMERZ', 'BKASH']
            .filter((m) => (0, gateways_1.gatewayConfig)(m).configured);
        if (!methods.length || this.rechecking)
            return 0;
        this.rechecking = true;
        let recovered = 0;
        try {
            const open = await this.prisma.payment.findMany({
                where: {
                    status: 'INITIATED', method: { in: [...methods] },
                    createdAt: { gte: new Date(now - 3 * 3600_000), lt: new Date(now - 2 * 60_000) },
                    order: { paymentStatus: { in: UNPAID } },
                },
                orderBy: { createdAt: 'desc' },
                take: 40,
            });
            for (const row of open) {
                if (!row.transactionId)
                    continue;
                try {
                    let body = null;
                    if (row.method === 'SSLCOMMERZ') {
                        const valId = await (0, gateway_client_1.findSslcommerzPayment)(row.transactionId);
                        if (valId)
                            body = { val_id: valId, tran_id: row.transactionId, value_a: row.orderId };
                    }
                    else {
                        const verified = await (0, gateway_client_1.queryBkash)(row.transactionId);
                        if (verified) {
                            body = { paymentID: row.transactionId, orderId: row.orderId,
                                alreadyTaken: TAKEN, verified };
                        }
                    }
                    if (!body)
                        continue;
                    const result = await this.completeGatewayPayment(row.method, body);
                    if (!result?.duplicate)
                        recovered += 1;
                }
                catch (err) {
                    this.logger.warn(`Recheck of payment ${row.id} failed: ${err?.message}`);
                }
            }
        }
        finally {
            this.rechecking = false;
        }
        if (recovered)
            this.logger.log(`Recovered ${recovered} payment(s) whose callback was lost`);
        return recovered;
    }
    async markStripeSettled(orderId, sessionId, paidAmount) {
        const order = await this.prisma.order.findUnique({ where: { id: orderId } });
        const commissionRate = await this.commissionRate(order?.kioskId);
        const flipped = await this.prisma.payment.updateMany({
            where: { transactionId: sessionId, orderId, status: 'INITIATED' },
            data: { status: 'SETTLED', settledAt: new Date(), amount: (0, money_1.money)(paidAmount), commissionRate },
        }).catch(() => ({ count: 0 }));
        if (!flipped?.count) {
            const existing = await this.prisma.payment
                .findUnique({ where: { transactionId: sessionId } })
                .catch(() => null);
            if (!existing) {
                await this.prisma.payment.create({
                    data: {
                        orderId, amount: (0, money_1.money)(paidAmount), method: 'STRIPE',
                        status: 'SETTLED', settledAt: new Date(), commissionRate,
                        transactionId: sessionId,
                    },
                }).catch(() => null);
            }
        }
    }
    async paymentSuccess(payload) {
        const { session_id, orderId } = payload;
        try {
            const session = await this.stripe.checkout.sessions.retrieve(session_id);
            if (session.metadata?.orderId !== orderId) {
                throw new common_1.BadRequestException('Session does not match order');
            }
            const existingOrder = await this.prisma.order.findUnique({ where: { id: orderId } });
            if (!existingOrder)
                throw new common_1.NotFoundException('Order not found');
            if (existingOrder.paymentStatus === 'COMPLETED') {
                return { message: 'Already processed', orderId };
            }
            if (session.payment_status === 'paid') {
                const paidAmount = (0, money_1.fromPaisa)(session.amount_total || 0);
                if (String(session.currency || '').toLowerCase() !== 'bdt' ||
                    !(0, gateways_1.amountCoversOrder)(paidAmount, existingOrder.totalAmount)) {
                    throw new common_1.BadRequestException('Stripe amount/currency mismatch');
                }
                const claimed = await this.prisma.order.updateMany({
                    where: { id: orderId, paymentStatus: { in: UNPAID } },
                    data: {
                        paymentStatus: 'COMPLETED',
                        printStatus: 'QUEUED',
                        paidAmount: (0, money_1.fromPaisa)(session.amount_total || 0),
                    },
                });
                if (claimed.count === 0)
                    return { message: 'Already processed', orderId };
                await this.markStripeSettled(orderId, session_id, paidAmount);
                const updatedOrder = await this.prisma.order.findUnique({ where: { id: orderId } });
                const jobSent = updatedOrder ? await this.dispatchPrint(updatedOrder) : false;
                if (!jobSent)
                    console.warn(`Kiosk ${updatedOrder?.kioskId ?? 'unknown'} OFFLINE. Order ${orderId} queued.`);
                (0, monitoring_1.emitAnalyticsEvent)('payment_completed', {
                    orderId, method: 'STRIPE', amount: paidAmount, status: 'COMPLETED',
                });
                return { message: 'Payment successful', orderId };
            }
            throw new common_1.BadRequestException('Payment not completed');
        }
        catch (error) {
            if (error instanceof common_1.BadRequestException || error instanceof common_1.NotFoundException)
                throw error;
            throw new common_1.BadRequestException(`Stripe Verification Error: ${error.message}`);
        }
    }
    static cashIntentTxnId(orderId) {
        return `CASH-INTENT-${orderId}`;
    }
    async recordCashIntent(orderId) {
        const order = await this.prisma.order.findUnique({ where: { id: orderId } });
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        if (order.paymentStatus === 'COMPLETED') {
            return { message: 'Order already paid', orderId, success: true,
                alreadyPaid: true };
        }
        await this.assertShopPaymentMethod(order, 'CASH');
        await this.prisma.payment.create({
            data: {
                orderId: order.id,
                amount: 0,
                method: 'CASH',
                status: 'INITIATED',
                transactionId: PaymentsService_1.cashIntentTxnId(order.id),
            },
        }).catch((err) => {
            if (err?.code === 'P2002')
                return null;
            throw err;
        });
        return {
            message: 'Cash intent recorded. Operator must confirm cash receipt via /cash-confirm.',
            orderId,
            success: true,
            requiresOperatorConfirmation: true,
            paymentStatus: order.paymentStatus,
            printStatus: order.printStatus,
            totalAmount: (0, money_1.money)(order.totalAmount),
        };
    }
    async confirmCashPayment(orderId, kioskScope) {
        const order = await this.prisma.order.findUnique({ where: { id: orderId } });
        if (!order)
            throw new common_1.NotFoundException('Order not found');
        if (kioskScope && order.kioskId !== kioskScope) {
            throw new common_1.ForbiddenException('Order belongs to another kiosk');
        }
        if (order.paymentStatus === 'COMPLETED') {
            return { message: 'Order already paid', orderId, success: true,
                alreadyPaid: true, dispatched: false };
        }
        if (['PRINTING', 'COMPLETED'].includes(order.printStatus)) {
            throw new common_1.ConflictException('Order is already printing/printed; cash-confirm refused to avoid a duplicate print');
        }
        const commissionRate = await this.commissionRate(order.kioskId);
        const claimed = await this.prisma.$transaction(async (tx) => {
            const res = await tx.order.updateMany({
                where: { id: orderId, paymentStatus: { in: UNPAID } },
                data: {
                    paymentStatus: 'COMPLETED',
                    printStatus: 'QUEUED',
                    paidAmount: (0, money_1.money)(order.totalAmount),
                },
            });
            if (res.count === 0)
                return 0;
            await tx.payment.create({
                data: {
                    orderId: order.id,
                    amount: (0, money_1.money)(order.totalAmount),
                    method: 'CASH',
                    status: 'SETTLED',
                    settledAt: new Date(),
                    commissionRate,
                    transactionId: `CASH-CONFIRMED-${Date.now()}-${order.id.slice(0, 8)}`,
                },
            });
            return res.count;
        });
        if (claimed === 0) {
            return { message: 'Order already paid', orderId, success: true,
                alreadyPaid: true, dispatched: false };
        }
        const updatedOrder = await this.prisma.order.findUnique({ where: { id: orderId } });
        const dispatched = await this.dispatchPrint(updatedOrder);
        (0, monitoring_1.emitAnalyticsEvent)('payment_completed', {
            orderId, method: 'CASH', amount: (0, money_1.money)(order.totalAmount), status: 'COMPLETED',
        });
        const awaitingPhoto = !dispatched && order.serviceType === 'PHOTO_STUDIO' &&
            !(0, photo_print_file_1.photoPrintFile)(await this.prisma.photoJob
                .findUnique({ where: { orderId } }).catch(() => null));
        return {
            message: dispatched
                ? 'Cash confirmed and print job dispatched.'
                : awaitingPhoto
                    ? 'Cash confirmed; the photo prints once it is ready.'
                    : 'Cash confirmed; kiosk offline, order queued for pending poll.',
            orderId,
            success: true,
            alreadyPaid: false,
            dispatched,
            awaitingPhoto,
        };
    }
    async listCashPending(opts = {}) {
        const limit = Math.min(100, Math.max(1, Math.floor(Number(opts.limit)) || 50));
        const maxAgeDays = Math.min(30, Math.max(1, Math.floor(Number(opts.maxAgeDays)) || (0, retention_1.retentionDays)('originals')));
        const since = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000);
        const kioskId = opts.kioskScope || opts.kioskId || undefined;
        const orders = await this.prisma.order.findMany({
            where: {
                ...(kioskId ? { kioskId } : {}),
                paymentStatus: { in: ['PENDING', 'PARTIAL'] },
                printStatus: 'WAITING_FOR_PAYMENT',
                createdAt: { gte: since },
                ...(opts.includeUnmarked
                    ? {}
                    : { payments: { some: {
                                transactionId: { startsWith: 'CASH-INTENT-' }
                            } } }),
            },
            include: {
                payments: {
                    where: { transactionId: { startsWith: 'CASH-INTENT-' } },
                    select: { createdAt: true },
                    orderBy: { createdAt: 'asc' },
                    take: 1,
                },
                photoJob: { select: { token: true } },
                designJob: { select: { token: true } },
                documentJob: { select: { token: true } },
                templateJob: { select: { token: true } },
                customer: { select: { name: true, phone: true } },
            },
            orderBy: { createdAt: 'asc' },
            take: limit,
        });
        const now = Date.now();
        const mapped = orders.map((o) => {
            const createdAt = new Date(o.createdAt);
            const phone = o.customer?.phone || o.userPhone || null;
            return {
                orderId: o.id,
                id: o.id,
                orderNumber: o.orderNumber,
                token: o.photoJob?.token || o.designJob?.token ||
                    o.documentJob?.token || o.templateJob?.token || null,
                serviceType: o.serviceType,
                kioskId: o.kioskId,
                totalAmount: (0, money_1.money)(o.totalAmount),
                paidAmount: (0, money_1.money)(o.paidAmount),
                amountDue: Math.max(0, (0, money_1.subMoney)(o.totalAmount, o.paidAmount)),
                currency: 'BDT',
                paymentStatus: o.paymentStatus,
                printStatus: o.printStatus,
                cashIntent: (o.payments?.length ?? 0) > 0,
                cashIntentAt: o.payments?.[0]?.createdAt ?? null,
                fileName: o.fileName ?? null,
                copyCount: o.copyCount,
                paperSize: o.paperSize,
                customerName: o.customer?.name ?? null,
                phoneLast4: phone ? String(phone).slice(-4) : null,
                ...(opts.fullPhone ? { userPhone: phone } : {}),
                createdAt,
                ageSeconds: Math.max(0, Math.floor((now - createdAt.getTime()) / 1000)),
            };
        });
        return { success: true, count: mapped.length, orders: mapped };
    }
    async handleWebhook(rawBody, signature) {
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        if (!webhookSecret)
            throw new Error('STRIPE_WEBHOOK_SECRET not configured');
        let event;
        try {
            event = this.stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
        }
        catch (err) {
            throw new common_1.BadRequestException(`Webhook signature verification failed: ${err.message}`);
        }
        if (event.type === 'checkout.session.completed') {
            const session = event.data.object;
            const orderId = session.metadata?.orderId;
            if (!orderId)
                return { received: true };
            if (session.payment_status !== 'paid')
                return { received: true };
            const order = await this.prisma.order.findUnique({ where: { id: orderId } });
            if (!order || order.paymentStatus === 'COMPLETED')
                return { received: true };
            const paidAmount = (0, money_1.fromPaisa)(session.amount_total || 0);
            if (String(session.currency || '').toLowerCase() !== 'bdt' ||
                !(0, gateways_1.amountCoversOrder)(paidAmount, order.totalAmount)) {
                throw new common_1.BadRequestException('Stripe amount/currency mismatch');
            }
            const claimed = await this.prisma.order.updateMany({
                where: { id: orderId, paymentStatus: { in: UNPAID } },
                data: {
                    paymentStatus: 'COMPLETED',
                    printStatus: 'QUEUED',
                    paidAmount: (0, money_1.fromPaisa)(session.amount_total || 0),
                },
            });
            if (claimed.count === 0)
                return { received: true };
            await this.markStripeSettled(orderId, session.id, paidAmount);
            const updated = await this.prisma.order.findUnique({ where: { id: orderId } });
            await this.dispatchPrint(updated || order);
            (0, monitoring_1.emitAnalyticsEvent)('payment_completed', {
                orderId, method: 'STRIPE', amount: paidAmount, status: 'COMPLETED',
            });
        }
        return { received: true };
    }
    async findAll(page = 1, limit = 50) {
        const pageNum = Math.max(1, Math.floor(Number(page)) || 1);
        const limitNum = Math.min(100, Math.max(1, Math.floor(Number(limit)) || 50));
        const skip = (pageNum - 1) * limitNum;
        return this.prisma.payment.findMany({
            skip,
            take: limitNum,
            orderBy: { createdAt: 'desc' },
        });
    }
    async findOne(id) {
        const payment = await this.prisma.payment.findUnique({ where: { id } });
        if (!payment)
            throw new common_1.NotFoundException('Payment not found');
        return payment;
    }
};
exports.PaymentsService = PaymentsService;
exports.PaymentsService = PaymentsService = PaymentsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        print_gateway_1.PrintGateway,
        storage_service_1.StorageService])
], PaymentsService);
//# sourceMappingURL=payments.service.js.map