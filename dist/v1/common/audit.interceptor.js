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
exports.AuditInterceptor = void 0;
const common_1 = require("@nestjs/common");
const rxjs_1 = require("rxjs");
const audit_service_1 = require("./audit.service");
const MUTATING = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);
const ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'OPERATOR']);
const EXPLICIT_AUTH_PATHS = [
    '/v1/auth/login',
    '/v1/auth/logout',
    '/v1/auth/change-password',
    '/v1/auth/forgot-password',
    '/v1/auth/reset-password',
];
let AuditInterceptor = class AuditInterceptor {
    audit;
    constructor(audit) {
        this.audit = audit;
    }
    intercept(context, next) {
        const req = context.switchToHttp().getRequest();
        const method = String(req?.method || '').toUpperCase();
        const path = String(req?.originalUrl || req?.url || '').split('?')[0];
        const user = req?.user;
        const shouldLog = this.audit &&
            MUTATING.has(method) &&
            user &&
            ADMIN_ROLES.has(user.role) &&
            !EXPLICIT_AUTH_PATHS.some((p) => path.endsWith(p));
        if (!shouldLog)
            return next.handle();
        const write = (statusCode) => {
            const segments = path.split('/').filter(Boolean);
            void this.audit.log({
                actorId: user.sub ?? user.id ?? null,
                actorEmail: user.email ?? null,
                actorRole: user.role ?? null,
                action: (0, audit_service_1.deriveAuditAction)(method, path),
                method,
                path,
                targetType: segments[1] ?? null,
                targetId: req?.params?.id ?? req?.params?.deviceId ?? req?.body?.orderId ?? null,
                statusCode,
                ip: req?.ip ?? req?.headers?.['x-forwarded-for'] ?? null,
                details: req?.body,
            });
        };
        return next.handle().pipe((0, rxjs_1.tap)({
            next: () => write(context.switchToHttp().getResponse()?.statusCode ?? 200),
            error: (err) => write(err?.status ?? err?.statusCode ?? 500),
        }));
    }
};
exports.AuditInterceptor = AuditInterceptor;
exports.AuditInterceptor = AuditInterceptor = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [audit_service_1.AuditService])
], AuditInterceptor);
//# sourceMappingURL=audit.interceptor.js.map