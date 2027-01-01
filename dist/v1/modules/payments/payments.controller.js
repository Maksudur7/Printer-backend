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
exports.PaymentsController = void 0;
const common_1 = require("@nestjs/common");
const payments_service_1 = require("./payments.service");
const refunds_service_1 = require("./refunds.service");
const gateway_client_1 = require("./gateway-client");
const jwt_auth_guard_1 = require("../../shared/guards/jwt-auth.guard");
const roles_guard_1 = require("../../shared/guards/roles.guard");
const kiosk_auth_guard_1 = require("../../shared/guards/kiosk-auth.guard");
const throttler_1 = require("@nestjs/throttler");
const client_ip_1 = require("../../common/client-ip");
const idempotency_interceptor_1 = require("../../common/idempotency.interceptor");
const order_access_1 = require("../../shared/guards/order-access");
let PaymentsController = class PaymentsController {
    paymentsService;
    refundsService;
    constructor(paymentsService, refundsService) {
        this.paymentsService = paymentsService;
        this.refundsService = refundsService;
    }
    async initiatePayment(body) {
        if (!body?.orderId) {
            throw new common_1.NotFoundException('Order ID is required');
        }
        return this.paymentsService.initPayment(body.orderId, body.method);
    }
    async initPayment(orderId, body) {
        return this.paymentsService.initPayment(orderId, body?.method);
    }
    async cashIntent(body) {
        if (!body?.orderId)
            throw new common_1.BadRequestException('Order ID is required');
        return this.paymentsService.recordCashIntent(body.orderId);
    }
    async cashConfirm(body, req) {
        if (!body?.orderId)
            throw new common_1.BadRequestException('Order ID is required');
        if (body.operatorConfirmed !== true) {
            throw new common_1.BadRequestException('operatorConfirmed=true is required');
        }
        return this.paymentsService.confirmCashPayment(body.orderId, req.kiosk?.deviceId);
    }
    async paymentSuccess(session_id, orderId, res) {
        if (!session_id || !orderId) {
            throw new common_1.NotFoundException('Missing payment details');
        }
        const result = await this.paymentsService.paymentSuccess({ session_id, orderId });
        const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim().replace(/\/$/, '');
        return res.redirect(`${frontendUrl}/payment/success?orderId=${encodeURIComponent(result.orderId)}`);
    }
    async sslcommerzIpn(body) {
        return this.paymentsService.completeGatewayPayment('SSLCOMMERZ', body);
    }
    sslcommerzSuccess(body, res) {
        return this.finishAtBrowser('SSLCOMMERZ', body, body?.value_a, res);
    }
    sslcommerzFail(body, res) {
        return res.redirect(303, this.checkoutUrl(body?.value_a, 'failed'));
    }
    sslcommerzCancel(body, res) {
        return res.redirect(303, this.checkoutUrl(body?.value_a, 'cancelled'));
    }
    async bkashCallback(query, res) {
        if (query.status !== 'success') {
            return res.redirect(303, this.checkoutUrl(query.orderId, query.status === 'cancel' ? 'cancelled' : 'failed'));
        }
        return this.finishAtBrowser('BKASH', query, query.orderId, res);
    }
    get site() {
        return (process.env.FRONTEND_URL || 'http://localhost:3000')
            .split(',')[0].trim().replace(/\/$/, '');
    }
    checkoutUrl(orderId, status) {
        const id = typeof orderId === 'string' ? orderId : '';
        return id
            ? `${this.site}/checkout?orderId=${encodeURIComponent(id)}&status=${status}`
            : `${this.site}/payment/fail`;
    }
    async finishAtBrowser(method, body, orderId, res) {
        try {
            const result = await this.paymentsService.completeGatewayPayment(method, body);
            return res.redirect(303, `${this.site}/payment/success?orderId=${encodeURIComponent(result.orderId)}`);
        }
        catch (err) {
            if (err instanceof gateway_client_1.GatewayUnreachable && typeof orderId === 'string' && orderId) {
                return res.redirect(303, `${this.site}/payment/success?orderId=${encodeURIComponent(orderId)}`);
            }
            return res.redirect(303, this.checkoutUrl(orderId, 'failed'));
        }
    }
    async nagadCallback(body) {
        return this.paymentsService.completeGatewayPayment('NAGAD', body);
    }
    async stripeWebhook(req) {
        const sig = req.headers['stripe-signature'];
        if (!sig)
            throw new common_1.BadRequestException('Missing Stripe signature');
        return this.paymentsService.handleWebhook(req.rawBody, sig);
    }
    async cashPending(req, kioskId, limit, includeUnmarked, maxAgeDays) {
        return this.paymentsService.listCashPending({
            kioskScope: req.kiosk?.deviceId,
            fullPhone: !req.kiosk,
            kioskId,
            limit: limit ? parseInt(limit, 10) : undefined,
            includeUnmarked: includeUnmarked === 'true',
            maxAgeDays: maxAgeDays ? parseInt(maxAgeDays, 10) : undefined,
        });
    }
    async createRefund(body, req) {
        return this.refundsService.create(body, req.user?.id || req.user?.email);
    }
    async listRefunds(status) {
        return this.refundsService.list(status);
    }
    async getRefund(id) {
        return this.refundsService.get(id);
    }
    async approveRefund(id, req) {
        return this.refundsService.approve(id, req.user?.id || req.user?.email);
    }
    async manualConfirmRefund(id, body, req) {
        return this.refundsService.manualConfirm(id, body || {}, req.user?.id || req.user?.email);
    }
    async failRefund(id, body) {
        return this.refundsService.fail(id, body?.note);
    }
    findAll(page, limit) {
        const pageNum = page ? parseInt(page, 10) : 1;
        const limitNum = limit ? parseInt(limit, 10) : 50;
        return this.paymentsService.findAll(pageNum, limitNum);
    }
    findOne(id) {
        return this.paymentsService.findOne(id);
    }
};
exports.PaymentsController = PaymentsController;
__decorate([
    (0, throttler_1.Throttle)(client_ip_1.CUSTOMER_STEP),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.UseGuards)(order_access_1.OrderAccessGuard),
    (0, common_1.Post)('initiate'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "initiatePayment", null);
__decorate([
    (0, throttler_1.Throttle)(client_ip_1.CUSTOMER_STEP),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.UseGuards)(order_access_1.OrderAccessGuard),
    (0, common_1.Post)('init/:orderId'),
    __param(0, (0, common_1.Param)('orderId')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "initPayment", null);
__decorate([
    (0, throttler_1.Throttle)(client_ip_1.CUSTOMER_STEP),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.UseGuards)(order_access_1.OrderAccessGuard),
    (0, common_1.Post)('cash-intent'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "cashIntent", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskAuthGuard),
    (0, common_1.Post)('cash-confirm'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "cashConfirm", null);
__decorate([
    (0, common_1.Get)('success'),
    __param(0, (0, common_1.Query)('session_id')),
    __param(1, (0, common_1.Query)('orderId')),
    __param(2, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "paymentSuccess", null);
__decorate([
    (0, common_1.Post)('sslcommerz/ipn'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "sslcommerzIpn", null);
__decorate([
    (0, common_1.Post)('sslcommerz/success'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], PaymentsController.prototype, "sslcommerzSuccess", null);
__decorate([
    (0, common_1.Post)('sslcommerz/fail'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], PaymentsController.prototype, "sslcommerzFail", null);
__decorate([
    (0, common_1.Post)('sslcommerz/cancel'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], PaymentsController.prototype, "sslcommerzCancel", null);
__decorate([
    (0, common_1.Get)('bkash/callback'),
    __param(0, (0, common_1.Query)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "bkashCallback", null);
__decorate([
    (0, common_1.Post)('nagad/callback'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "nagadCallback", null);
__decorate([
    (0, common_1.Post)('webhook'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "stripeWebhook", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, common_1.Get)('cash-pending'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('kioskId')),
    __param(2, (0, common_1.Query)('limit')),
    __param(3, (0, common_1.Query)('includeUnmarked')),
    __param(4, (0, common_1.Query)('maxAgeDays')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, String, String]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "cashPending", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Post)('refunds'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "createRefund", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)('refunds'),
    __param(0, (0, common_1.Query)('status')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "listRefunds", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)('refunds/:id'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "getRefund", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Post)('refunds/:id/approve'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "approveRefund", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Post)('refunds/:id/manual-confirm'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "manualConfirmRefund", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Post)('refunds/:id/fail'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], PaymentsController.prototype, "failRefund", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)(),
    __param(0, (0, common_1.Query)('page')),
    __param(1, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], PaymentsController.prototype, "findAll", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], PaymentsController.prototype, "findOne", null);
exports.PaymentsController = PaymentsController = __decorate([
    (0, common_1.Controller)('v1/payments'),
    __metadata("design:paramtypes", [payments_service_1.PaymentsService,
        refunds_service_1.RefundsService])
], PaymentsController);
//# sourceMappingURL=payments.controller.js.map