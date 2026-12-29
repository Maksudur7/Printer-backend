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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OptionalAdminGuard = exports.JwtAuthGuard = exports.AllowUnapproved = exports.ALLOW_UNAPPROVED_KEY = void 0;
exports.jwtSecret = jwtSecret;
exports.verifyTokenIdentity = verifyTokenIdentity;
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const jwt = __importStar(require("jsonwebtoken"));
const prisma_service_1 = require("../prisma/prisma.service");
const session_1 = require("./session");
exports.ALLOW_UNAPPROVED_KEY = 'allowUnapproved';
const AllowUnapproved = () => (0, common_1.SetMetadata)(exports.ALLOW_UNAPPROVED_KEY, true);
exports.AllowUnapproved = AllowUnapproved;
function jwtSecret() {
    const secret = (process.env.JWT_SECRET || '').trim();
    if (secret)
        return secret;
    if (process.env.NODE_ENV === 'production') {
        throw new Error('FATAL: JWT_SECRET environment variable is required.');
    }
    return 'dev-only-insecure-jwt-secret-change-me';
}
async function verifyTokenIdentity(prisma, decoded) {
    if (!prisma?.user?.findUnique)
        return decoded;
    const user = await prisma.user.findUnique({
        where: { id: decoded.sub },
        select: {
            id: true,
            email: true,
            role: true,
            isApproved: true,
            tokenVersion: true,
        },
    });
    if (!user)
        return null;
    if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0))
        return null;
    return {
        ...decoded,
        sub: user.id,
        email: user.email,
        role: user.role,
        isApproved: user.isApproved,
        tv: user.tokenVersion ?? 0,
    };
}
let JwtAuthGuard = class JwtAuthGuard {
    reflector;
    prisma;
    constructor(reflector, prisma) {
        this.reflector = reflector;
        this.prisma = prisma;
    }
    async canActivate(context) {
        const request = context.switchToHttp().getRequest();
        const found = (0, session_1.adminTokenFrom)(request);
        if (!found) {
            throw new common_1.UnauthorizedException('Missing or invalid Authorization header');
        }
        const dropCookie = () => {
            if (found.fromCookie) {
                (0, session_1.writeSessionCookie)(request, context.switchToHttp().getResponse(), '');
            }
        };
        let decoded;
        try {
            decoded = jwt.verify(found.token, jwtSecret(), {
                algorithms: ['HS256'],
            });
        }
        catch {
            dropCookie();
            throw new common_1.UnauthorizedException('Invalid or expired token');
        }
        let identity;
        try {
            identity = await verifyTokenIdentity(this.prisma, decoded);
        }
        catch {
            throw new common_1.ServiceUnavailableException('Session check unavailable; please retry');
        }
        if (!identity) {
            dropCookie();
            throw new common_1.UnauthorizedException('Session revoked; please log in again');
        }
        const allowUnapproved = this.reflector?.getAllAndOverride(exports.ALLOW_UNAPPROVED_KEY, [context.getHandler(), context.getClass()]);
        if (!allowUnapproved && !identity.isApproved && identity.role !== 'SUPER_ADMIN') {
            throw new common_1.UnauthorizedException('Account pending administrator approval');
        }
        request.user = identity;
        return true;
    }
};
exports.JwtAuthGuard = JwtAuthGuard;
exports.JwtAuthGuard = JwtAuthGuard = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Optional)()),
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [core_1.Reflector,
        prisma_service_1.PrismaService])
], JwtAuthGuard);
let OptionalAdminGuard = class OptionalAdminGuard {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async canActivate(context) {
        const request = context.switchToHttp().getRequest();
        try {
            const found = (0, session_1.adminTokenFrom)(request);
            if (found) {
                const decoded = jwt.verify(found.token, jwtSecret(), {
                    algorithms: ['HS256'],
                });
                const identity = await verifyTokenIdentity(this.prisma, decoded);
                if (identity &&
                    ['ADMIN', 'SUPER_ADMIN'].includes(identity.role) &&
                    (identity.isApproved || identity.role === 'SUPER_ADMIN')) {
                    request.user = identity;
                }
            }
        }
        catch {
        }
        return true;
    }
};
exports.OptionalAdminGuard = OptionalAdminGuard;
exports.OptionalAdminGuard = OptionalAdminGuard = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], OptionalAdminGuard);
//# sourceMappingURL=jwt-auth.guard.js.map