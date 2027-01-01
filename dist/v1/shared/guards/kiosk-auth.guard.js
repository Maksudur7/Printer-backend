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
exports.KioskRegistrationGuard = exports.OptionalShopGuard = exports.KioskOrAdminGuard = exports.KioskAuthGuard = void 0;
exports.timingSafeEqualStr = timingSafeEqualStr;
exports.resolveDeviceId = resolveDeviceId;
const common_1 = require("@nestjs/common");
const crypto = __importStar(require("crypto"));
const jwt = __importStar(require("jsonwebtoken"));
const prisma_service_1 = require("../prisma/prisma.service");
const jwt_auth_guard_1 = require("./jwt-auth.guard");
const session_1 = require("./session");
function timingSafeEqualStr(a, b) {
    const ba = Buffer.from(a || '');
    const bb = Buffer.from(b || '');
    if (ba.length !== bb.length) {
        crypto.timingSafeEqual(ba, ba);
        return false;
    }
    return crypto.timingSafeEqual(ba, bb);
}
function extractSecret(req) {
    const header = req.headers?.['x-kiosk-secret'];
    if (header)
        return String(header);
    const auth = req.headers?.authorization;
    if (auth?.startsWith('Bearer '))
        return auth.slice(7);
    return '';
}
async function resolveDeviceId(prisma, req) {
    const paramDevice = req.params?.deviceId || req.params?.kioskId;
    if (paramDevice)
        return String(paramDevice);
    const jobId = req.params?.jobId;
    if (jobId) {
        for (const model of ['photoJob', 'designJob', 'documentJob', 'templateJob']) {
            const job = await prisma[model]?.findUnique({
                where: { id: String(jobId) }, select: { kioskId: true },
            }).catch(() => null);
            if (job)
                return job.kioskId;
        }
    }
    const orderId = req.body?.orderId || req.params?.orderId;
    if (orderId) {
        const order = await prisma.order.findUnique({
            where: { id: String(orderId) },
            select: { kioskId: true },
        });
        if (order)
            return order.kioskId;
    }
    const supplied = req.body?.kioskId ||
        req.body?.deviceId ||
        req.query?.kioskId ||
        req.query?.deviceId ||
        req.headers?.['x-device-id'];
    return supplied ? String(supplied) : '';
}
let KioskAuthGuard = class KioskAuthGuard {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async canActivate(context) {
        const req = context.switchToHttp().getRequest();
        const deviceId = await resolveDeviceId(this.prisma, req);
        if (!deviceId) {
            throw new common_1.UnauthorizedException('Kiosk deviceId is required');
        }
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (!kiosk)
            throw new common_1.UnauthorizedException('Unknown kiosk');
        if (!kiosk.apiSecret) {
            throw new common_1.UnauthorizedException('Kiosk secret not provisioned; admin must rotate/provision it first');
        }
        const secret = extractSecret(req);
        if (!secret || !timingSafeEqualStr(secret, kiosk.apiSecret)) {
            throw new common_1.UnauthorizedException('Invalid kiosk secret');
        }
        req.kiosk = { deviceId: kiosk.deviceId, id: kiosk.id };
        return true;
    }
};
exports.KioskAuthGuard = KioskAuthGuard;
exports.KioskAuthGuard = KioskAuthGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], KioskAuthGuard);
let KioskOrAdminGuard = class KioskOrAdminGuard {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async canActivate(context) {
        const req = context.switchToHttp().getRequest();
        const jwtSecret = process.env.JWT_SECRET;
        const found = req.headers?.['x-kiosk-secret'] ? null : (0, session_1.adminTokenFrom)(req);
        if (found && jwtSecret) {
            try {
                const decoded = jwt.verify(found.token, jwtSecret, {
                    algorithms: ['HS256'],
                });
                const user = await (0, jwt_auth_guard_1.verifyTokenIdentity)(this.prisma, decoded);
                if (user &&
                    ['ADMIN', 'SUPER_ADMIN'].includes(user.role) &&
                    (user.isApproved || user.role === 'SUPER_ADMIN')) {
                    req.user = user;
                    return true;
                }
            }
            catch {
            }
        }
        return new KioskAuthGuard(this.prisma).canActivate(context);
    }
};
exports.KioskOrAdminGuard = KioskOrAdminGuard;
exports.KioskOrAdminGuard = KioskOrAdminGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], KioskOrAdminGuard);
let OptionalShopGuard = class OptionalShopGuard {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async canActivate(context) {
        await new KioskOrAdminGuard(this.prisma).canActivate(context).catch(() => false);
        return true;
    }
};
exports.OptionalShopGuard = OptionalShopGuard;
exports.OptionalShopGuard = OptionalShopGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], OptionalShopGuard);
let KioskRegistrationGuard = class KioskRegistrationGuard {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async canActivate(context) {
        const req = context.switchToHttp().getRequest();
        const regSecret = (process.env.KIOSK_REGISTRATION_SECRET || '').trim();
        const provided = String(req.headers?.['x-registration-secret'] || '');
        if (regSecret && provided && timingSafeEqualStr(provided, regSecret)) {
            return true;
        }
        return new KioskOrAdminGuard(this.prisma).canActivate(context).catch(() => {
            throw new common_1.UnauthorizedException('Kiosk registration requires admin auth or x-registration-secret');
        });
    }
};
exports.KioskRegistrationGuard = KioskRegistrationGuard;
exports.KioskRegistrationGuard = KioskRegistrationGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], KioskRegistrationGuard);
//# sourceMappingURL=kiosk-auth.guard.js.map