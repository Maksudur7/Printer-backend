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
var OtpService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OtpService = void 0;
const common_1 = require("@nestjs/common");
const crypto = __importStar(require("crypto"));
let OtpService = OtpService_1 = class OtpService {
    logger = new common_1.Logger(OtpService_1.name);
    store = new Map();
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
        for (const [k, v] of this.store) {
            if (v.exp < now)
                this.store.delete(k);
        }
        if (this.store.size > 10000) {
            throw new common_1.BadRequestException('OTP service busy; try again later');
        }
        const prev = this.store.get(phone);
        if (prev && now - prev.lastReq < 60_000) {
            throw new common_1.BadRequestException('OTP already sent; wait 60 seconds');
        }
        const code = String(crypto.randomInt(100000, 1000000));
        this.store.set(phone, { hash: this.hash(phone, code), exp: now + 5 * 60_000, attempts: 0, lastReq: now });
        const webhook = process.env.SMS_WEBHOOK_URL;
        if (webhook) {
            let res;
            try {
                res = await fetch(webhook, { method: 'POST', headers: { 'Content-Type': 'application/json',
                        ...(process.env.SMS_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.SMS_WEBHOOK_TOKEN}` } : {}) },
                    body: JSON.stringify({ phone, message: `SmartPrint OTP: ${code} (5 min)` }),
                    signal: AbortSignal.timeout(10000) });
            }
            catch {
                this.store.delete(phone);
                throw new common_1.BadRequestException('SMS sending failed');
            }
            if (!res.ok) {
                this.store.delete(phone);
                throw new common_1.BadRequestException('SMS sending failed');
            }
            return { success: true, message: 'OTP sent via SMS' };
        }
        if (process.env.OTP_DEV_MODE === 'true' && process.env.NODE_ENV !== 'production') {
            this.logger.warn(`OTP_DEV_MODE code for ${phone}: ${code}`);
            return { success: true, message: 'OTP generated (dev mode)', devCode: code };
        }
        this.store.delete(phone);
        throw new common_1.BadRequestException('SMS OTP is not configured (set SMS_WEBHOOK_URL) or use customer PIN');
    }
    verifyOtp(phone, code) {
        const rec = this.store.get(phone);
        if (!rec || rec.exp < Date.now())
            throw new common_1.BadRequestException('OTP expired; request a new one');
        if (++rec.attempts > 5) {
            this.store.delete(phone);
            throw new common_1.BadRequestException('Too many OTP attempts');
        }
        const a = Buffer.from(rec.hash);
        const b = Buffer.from(this.hash(phone, String(code || '')));
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
            throw new common_1.BadRequestException('Wrong OTP');
        }
        this.store.delete(phone);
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
    (0, common_1.Injectable)()
], OtpService);
//# sourceMappingURL=otp.service.js.map