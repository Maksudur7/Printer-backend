"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderAccessGuard = void 0;
exports.orderKey = orderKey;
exports.withOrderKey = withOrderKey;
const common_1 = require("@nestjs/common");
const crypto = __importStar(require("crypto"));
const jwt = __importStar(require("jsonwebtoken"));
const prisma_service_1 = require("../prisma/prisma.service");
const jwt_auth_guard_1 = require("./jwt-auth.guard");
const kiosk_auth_guard_1 = require("./kiosk-auth.guard");
const session_1 = require("./session");
function orderKey(orderId) {
    return crypto.createHmac('sha256', (0, jwt_auth_guard_1.jwtSecret)())
        .update(`order-access:v1:${orderId}`)
        .digest('base64url')
        .slice(0, 32);
}
function withOrderKey(result, orderId = result?.orderId) {
    return orderId ? { ...result, accessKey: orderKey(orderId) } : result;
}
const JOB_MODELS = ['photoJob', 'designJob', 'documentJob', 'templateJob'];
let OrderAccessGuard = class OrderAccessGuard {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async canActivate(context) {
        const req = context.switchToHttp().getRequest();
        const target = await this.target(req);
        const key = req.headers?.['x-order-key'];
        if (target.orderId && typeof key === 'string' &&
            (0, kiosk_auth_guard_1.timingSafeEqualStr)(key, orderKey(target.orderId))) {
            return true;
        }
        if (await this.isAdmin(req) || await this.isOwningShop(req, target))
            return true;
        throw new common_1.UnauthorizedException({
            code: 'ORDER_KEY_REQUIRED',
            message: 'যে ফোন বা ব্রাউজার থেকে অর্ডার দিয়েছিলেন সেখান থেকে খুলুন, অথবা টোকেন দিয়ে খুঁজুন।',
        });
    }
    async target(req) {
        const params = req.params ?? {};
        if (params.jobId) {
            for (const model of JOB_MODELS) {
                const job = await this.prisma[model]?.findUnique({
                    where: { id: String(params.jobId) },
                    select: { orderId: true, kioskId: true },
                }).catch(() => null);
                if (job)
                    return { orderId: job.orderId ?? undefined, kioskId: job.kioskId };
            }
            return {};
        }
        const orderId = params.orderId ?? params.id ?? req.body?.orderId;
        return typeof orderId === 'string' && orderId ? { orderId } : {};
    }
    async isAdmin(req) {
        const found = (0, session_1.adminTokenFrom)(req);
        if (!found)
            return false;
        try {
            const decoded = jwt.verify(found.token, (0, jwt_auth_guard_1.jwtSecret)(), { algorithms: ['HS256'] });
            const user = await (0, jwt_auth_guard_1.verifyTokenIdentity)(this.prisma, decoded);
            if (!user || !['ADMIN', 'SUPER_ADMIN'].includes(user.role) ||
                !(user.isApproved || user.role === 'SUPER_ADMIN'))
                return false;
            req.user = user;
            return true;
        }
        catch {
            return false;
        }
    }
    async isOwningShop(req, target) {
        const secret = req.headers?.['x-kiosk-secret'];
        if (!secret)
            return false;
        const kioskId = target.kioskId ?? (target.orderId
            ? (await this.prisma.order.findUnique({
                where: { id: target.orderId }, select: { kioskId: true },
            }))?.kioskId
            : undefined);
        if (!kioskId)
            return false;
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId: kioskId } });
        return !!kiosk?.apiSecret && (0, kiosk_auth_guard_1.timingSafeEqualStr)(String(secret), kiosk.apiSecret);
    }
};
exports.OrderAccessGuard = OrderAccessGuard;
exports.OrderAccessGuard = OrderAccessGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], OrderAccessGuard);
//# sourceMappingURL=order-access.js.map