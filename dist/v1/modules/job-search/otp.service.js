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
var OtpService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OtpService = void 0;
const common_1 = require("@nestjs/common");
const crypto = __importStar(require("crypto"));
const sms_1 = require("../../shared/sms/sms");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const LIFETIME_MS = 5 * 60_000;
const RESEND_AFTER_MS = 60_000;
const MAX_ATTEMPTS = 5;
function isLocalSite() {
    return (process.env.FRONTEND_URL || 'http://localhost:3000').split(',').every((url) => {
        try {
            const host = new URL(url.trim()).hostname;
            return host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' ||
                /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d+(\.\d+){0,2}$/.test(host);
        }
        catch {
            return false;
        }
    });
}
let OtpService = OtpService_1 = class OtpService {
    prisma;
    logger = new common_1.Logger(OtpService_1.name);
    memory = new Map();
    constructor(prisma) {
        this.prisma = prisma;
    }
    get rows() {
        const table = this.prisma?.otpCode;
        if (table)
            return table;
        const memory = this.memory;
        return {
            findUnique: async ({ where }) => memory.get(where.phone) ?? null,
            upsert: async ({ where, create, update }) => {
                memory.set(where.phone, memory.has(where.phone)
                    ? { ...memory.get(where.phone), ...update } : create);
            },
            updateMany: async ({ where }) => {
                const row = memory.get(where.phone);
                if (!row || row.attempts >= where.attempts.lt)
                    return { count: 0 };
                row.attempts += 1;
                return { count: 1 };
            },
            deleteMany: async ({ where }) => ({ count: where.phone && memory.delete(where.phone) ? 1 : 0 }),
        };
    }
    secret() {
        const secret = process.env.OTP_SECRET || process.env.JWT_SECRET;
        if (secret)
            return secret;
        if (process.env.NODE_ENV === 'production') {
            throw new Error('OTP_SECRET or JWT_SECRET is required in production');
        }
        return 'dev-only-change-me';
    }
    hash(phone, code) {
        return crypto.createHmac('sha256', this.secret()).update(`${phone}.${code}`).digest('hex');
    }
    async requestOtp(phone) {
        const now = Date.now();
        await this.rows.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
        const prev = await this.rows.findUnique({ where: { phone } });
        if (prev && now - new Date(prev.requestedAt).getTime() < RESEND_AFTER_MS) {
            throw new common_1.BadRequestException('OTP already sent; wait 60 seconds');
        }
        const code = String(crypto.randomInt(100000, 1000000));
        const fresh = {
            hash: this.hash(phone, code), attempts: 0,
            expiresAt: new Date(now + LIFETIME_MS), requestedAt: new Date(now),
        };
        await this.rows.upsert({ where: { phone }, create: { phone, ...fresh }, update: fresh });
        const forget = () => this.rows.deleteMany({ where: { phone } });
        if ((0, sms_1.smsConfigured)()) {
            if (!(await (0, sms_1.sendSms)(phone, `SmartPrint OTP: ${code} (5 min)`))) {
                await forget();
                throw new common_1.BadRequestException('SMS sending failed');
            }
            return { success: true, message: 'OTP sent via SMS' };
        }
        if (process.env.OTP_DEV_MODE === 'true' && process.env.NODE_ENV !== 'production' &&
            isLocalSite()) {
            this.logger.warn(`OTP_DEV_MODE code for ${phone}: ${code}`);
            return { success: true, message: 'OTP generated (dev mode)', devCode: code };
        }
        await forget();
        throw new common_1.BadRequestException('SMS OTP is not configured (set ALPHA_SMS_API_KEY or SMS_WEBHOOK_URL) or use customer PIN');
    }
    async verifyOtp(phone, code) {
        const rec = await this.rows.findUnique({ where: { phone } });
        if (!rec || new Date(rec.expiresAt).getTime() < Date.now()) {
            throw new common_1.BadRequestException('OTP expired; request a new one');
        }
        const counted = await this.rows.updateMany({
            where: { phone, attempts: { lt: MAX_ATTEMPTS } },
            data: { attempts: { increment: 1 } },
        });
        if (!counted.count)
            throw new common_1.BadRequestException('Too many OTP attempts');
        const a = Buffer.from(rec.hash);
        const b = Buffer.from(this.hash(phone, String(code || '')));
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
            throw new common_1.BadRequestException('Wrong OTP');
        }
        const used = await this.rows.deleteMany({ where: { phone, hash: rec.hash } });
        if (!used.count)
            throw new common_1.BadRequestException('OTP expired; request a new one');
        return this.issueToken(phone);
    }
    issueToken(phone) {
        const exp = Math.floor(Date.now() / 1000) + 15 * 60;
        const payload = Buffer.from(JSON.stringify({ phone, exp })).toString('base64url');
        const sig = crypto.createHmac('sha256', this.secret()).update(payload).digest('base64url');
        return `${payload}.${sig}`;
    }
    verifyToken(token) {
        if (!token)
            return null;
        const [payload, sig] = token.split('.');
        if (!payload || !sig)
            return null;
        const expected = crypto.createHmac('sha256', this.secret()).update(payload).digest('base64url');
        const a = Buffer.from(expected);
        const b = Buffer.from(sig);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b))
            return null;
        try {
            const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
            if (data.exp < Math.floor(Date.now() / 1000))
                return null;
            return data.phone;
        }
        catch {
            return null;
        }
    }
};
exports.OtpService = OtpService;
exports.OtpService = OtpService = OtpService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], OtpService);
//# sourceMappingURL=otp.service.js.map