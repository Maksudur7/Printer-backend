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
var StorageService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StorageService = void 0;
const common_1 = require("@nestjs/common");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const crypto = __importStar(require("crypto"));
let StorageService = StorageService_1 = class StorageService {
    logger = new common_1.Logger(StorageService_1.name);
    uploadsDir = path.resolve(process.cwd(), process.env.UPLOADS_DIR || 'uploads');
    constructor() {
        if (!this.s3Configured() && !fs.existsSync(this.uploadsDir)) {
            fs.mkdirSync(this.uploadsDir, { recursive: true });
        }
    }
    s3Configured() {
        return !!(process.env.S3_BUCKET && process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY);
    }
    s3() {
        return {
            bucket: process.env.S3_BUCKET,
            key: process.env.S3_ACCESS_KEY,
            secret: process.env.S3_SECRET_KEY,
            region: process.env.S3_REGION || 'auto',
            endpoint: (process.env.S3_ENDPOINT || 'https://s3.amazonaws.com').replace(/\/$/, ''),
        };
    }
    cleanKey(k) {
        const clean = String(k).replace(/\\/g, '/').replace(/^\/+/, '').replace(/^uploads\//, '');
        if (clean.includes('..'))
            throw new Error('Invalid storage key');
        return clean;
    }
    async saveFile(relativeKey, buffer, contentType = 'application/octet-stream') {
        const key = this.cleanKey(relativeKey);
        if (this.s3Configured()) {
            const url = this.presign('PUT', key, 900);
            const res = await fetch(url, { method: 'PUT', body: buffer, headers: { 'Content-Type': contentType } });
            if (!res.ok)
                throw new Error(`S3 upload failed: ${res.status}`);
            this.logger.log(`Saved to S3: ${key}`);
            return key;
        }
        const fullPath = path.resolve(this.uploadsDir, key);
        if (!fullPath.startsWith(this.uploadsDir + path.sep))
            throw new Error('Invalid storage key');
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        fs.writeFileSync(fullPath, buffer);
        return key;
    }
    async readFile(relativeKey) {
        const key = this.cleanKey(relativeKey);
        if (this.s3Configured()) {
            const res = await fetch(this.presign('GET', key, 300));
            if (!res.ok)
                throw new Error(`S3 download failed: ${res.status}`);
            return Buffer.from(await res.arrayBuffer());
        }
        return fs.promises.readFile(this.localPath(key));
    }
    async deleteFile(relativeKey) {
        const key = this.cleanKey(relativeKey);
        if (!key)
            throw new Error('Invalid storage key');
        if (this.s3Configured()) {
            const res = await fetch(this.presign('DELETE', key, 300), { method: 'DELETE' });
            if (!res.ok && res.status !== 404)
                throw new Error(`S3 delete failed: ${res.status}`);
            return;
        }
        await fs.promises.rm(this.localPath(key), { force: true });
    }
    fileExists(relativeKey) {
        if (this.s3Configured())
            return true;
        return fs.existsSync(path.resolve(this.uploadsDir, this.cleanKey(relativeKey)));
    }
    localPath(relativeKey) {
        const full = path.resolve(this.uploadsDir, this.cleanKey(relativeKey));
        if (full !== this.uploadsDir && !full.startsWith(this.uploadsDir + path.sep)) {
            throw new Error('Invalid storage key');
        }
        return full;
    }
    getSignedUrl(relativeKey, ttlSeconds = 3600, scopeKioskId) {
        const key = this.cleanKey(relativeKey);
        if (this.s3Configured())
            return this.presign('GET', key, ttlSeconds);
        const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
        const scope = String(scopeKioskId || '').trim();
        const sig = this.localSig(key, exp, scope || undefined);
        const base = (process.env.BACKEND_URL || process.env.APP_URL || 'http://localhost:5000').trim().replace(/\/$/, '');
        const scopeParam = scope ? `&scope=${encodeURIComponent(scope)}` : '';
        return `${base}/v1/files/download?key=${encodeURIComponent(key)}&exp=${exp}${scopeParam}&sig=${sig}`;
    }
    getFileUrl(relativeKey) {
        return this.getSignedUrl(relativeKey);
    }
    localSig(key, exp, scope) {
        const secret = process.env.FILE_SIGNING_SECRET || process.env.JWT_SECRET;
        const payload = scope ? `${key}.${exp}.${scope}` : `${key}.${exp}`;
        if (!secret) {
            if (process.env.NODE_ENV === 'production') {
                throw new Error('FILE_SIGNING_SECRET or JWT_SECRET is required in production');
            }
            return crypto.createHmac('sha256', 'dev-only-change-me')
                .update(payload).digest('hex');
        }
        return crypto.createHmac('sha256', secret).update(payload).digest('hex');
    }
    verifyLocalSig(key, exp, sig, scope) {
        if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000))
            return false;
        let clean;
        try {
            clean = this.cleanKey(key);
        }
        catch {
            return false;
        }
        if (!clean)
            return false;
        const expected = this.localSig(clean, exp, String(scope || '').trim() || undefined);
        const a = Buffer.from(expected);
        const b = Buffer.from(String(sig || ''));
        return a.length === b.length && crypto.timingSafeEqual(a, b);
    }
    presign(method, key, ttl) {
        const { bucket, key: access, secret, region, endpoint } = this.s3();
        const now = new Date();
        const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
        const date = amzDate.slice(0, 8);
        const host = new URL(endpoint).host;
        const uri = `/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
        const scope = `${date}/${region}/s3/aws4_request`;
        const params = new URLSearchParams({
            'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
            'X-Amz-Credential': `${access}/${scope}`,
            'X-Amz-Date': amzDate,
            'X-Amz-Expires': String(ttl),
            'X-Amz-SignedHeaders': 'host',
        });
        const canonical = [method, uri, params.toString(), `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
        const toSign = ['AWS4-HMAC-SHA256', amzDate, scope,
            crypto.createHash('sha256').update(canonical).digest('hex')].join('\n');
        const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
        const kSigning = hmac(hmac(hmac(hmac('AWS4' + secret, date), region), 's3'), 'aws4_request');
        const signature = crypto.createHmac('sha256', kSigning).update(toSign).digest('hex');
        return `${endpoint}${uri}?${params.toString()}&X-Amz-Signature=${signature}`;
    }
};
exports.StorageService = StorageService;
exports.StorageService = StorageService = StorageService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], StorageService);
//# sourceMappingURL=storage.service.js.map