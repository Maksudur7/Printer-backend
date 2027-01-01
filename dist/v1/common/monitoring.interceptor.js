"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MonitoringInterceptor = void 0;
const common_1 = require("@nestjs/common");
const rxjs_1 = require("rxjs");
const monitoring_1 = require("./monitoring");
const ORDER_ROUTE = /^\/v1\/(order\/upload|photo-studio\/(upload|reprint\/[^/]+)|design-studio\/(jobs|reprint\/[^/]+)|document-studio\/(jobs|reprint\/[^/]+)|template-studio\/(jobs|reprint\/[^/]+)|search\/reprint)$/;
const PAYMENT_ROUTE = /^\/v1\/payments\/(initiate|init\/[^/]+|cash-intent)$/;
let MonitoringInterceptor = class MonitoringInterceptor {
    async intercept(context, next) {
        const req = context.switchToHttp().getRequest();
        const path = String(req.url || '').split('?')[0];
        const isOrder = ORDER_ROUTE.test(path);
        const isPayment = PAYMENT_ROUTE.test(path);
        if (String(req.method || '').toUpperCase() !== 'POST' || (!isOrder && !isPayment)) {
            return next.handle();
        }
        try {
            const result = await (0, rxjs_1.lastValueFrom)(next.handle());
            if (!req.idempotencyReplay) {
                if (isOrder) {
                    (0, monitoring_1.emitAnalyticsEvent)('order_created', {
                        route: path,
                        kioskId: req.body?.kioskId,
                        orderId: result?.orderId || result?.id,
                        serviceType: result?.serviceType,
                        amount: result?.totalAmount,
                        status: 'CREATED',
                    });
                }
                else if (result?.success === false) {
                    (0, monitoring_1.emitFailureEvent)('payment_failed', {
                        route: path,
                        orderId: req.body?.orderId || req.params?.orderId,
                        method: req.body?.method,
                        status: result?.paymentStatus || 'PENDING',
                        code: 'PAYMENT_NOT_AVAILABLE',
                    });
                }
                else {
                    (0, monitoring_1.emitAnalyticsEvent)('payment_initiated', {
                        route: path,
                        orderId: req.body?.orderId || req.params?.orderId,
                        method: req.body?.method,
                        status: 'INITIATED',
                    });
                }
            }
            return (0, rxjs_1.of)(result);
        }
        catch (err) {
            (0, monitoring_1.emitFailureEvent)(isPayment ? 'payment_failed' : 'order_failed', {
                route: path,
                kioskId: req.body?.kioskId,
                orderId: req.body?.orderId || req.params?.orderId,
                method: req.body?.method,
                code: err?.response?.code || err?.code,
                httpStatus: err?.status,
            });
            throw err;
        }
    }
};
exports.MonitoringInterceptor = MonitoringInterceptor;
exports.MonitoringInterceptor = MonitoringInterceptor = __decorate([
    (0, common_1.Injectable)()
], MonitoringInterceptor);
//# sourceMappingURL=monitoring.interceptor.js.map