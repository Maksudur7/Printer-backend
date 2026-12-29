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
exports.IdempotencyInterceptor = void 0;
exports.clearIdempotencyMemoryStore = clearIdempotencyMemoryStore;
const common_1 = require("@nestjs/common");
const rxjs_1 = require("rxjs");
const crypto = __importStar(require("crypto"));
const fs = __importStar(require("fs"));
const prisma_service_1 = require("../shared/prisma/prisma.service");
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const memoryStore = new Map();
function clearIdempotencyMemoryStore() {
    memoryStore.clear();
}
function stableStringify(value) {
    if (value === null || typeof value !== 'object') {
        return JSON.stringify(value) ?? 'null';
    }
    if (Array.isArray(value)) {
        return `[${value.map(stableStringify).join(',')}]`;
    }
    const entries = Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries
        .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
        .join(',')}}`;
}
async function fileDigest(file) {
    if (!file)
        return null;
    const meta = `${file.originalname || ''}|${file.size || 0}|${file.mimetype || ''}`;
    try {
        if (file.buffer) {
            return `${meta}|${crypto.createHash('sha256').update(file.buffer).digest('hex')}`;
        }
        if (file.path && fs.existsSync(file.path)) {
            const hash = crypto.createHash('sha256');
            await new Promise((resolve, reject) => {
                const stream = fs.createReadStream(file.path);
                stream.on('data', (chunk) => hash.update(chunk));
                stream.on('end', resolve);
                stream.on('error', reject);
            });
            return `${meta}|${hash.digest('hex')}`;
        }
    }
    catch {
    }
    return meta;
}
function uploadedFiles(req) {
    const many = req.files
        ? Array.isArray(req.files) ? req.files : Object.values(req.files).flat()
        : [];
    return [req.file, ...many].filter(Boolean);
}
function isMissingTableError(err) {
    return ['P2021', 'P2022'].includes(err?.code);
}
let IdempotencyInterceptor = class IdempotencyInterceptor {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    delegate() {
        const d = this.prisma?.idempotencyRecord;
        return d?.findUnique && d?.create ? d : null;
    }
    async intercept(context, next) {
        const req = context.switchToHttp().getRequest();
        if (String(req.method || '').toUpperCase() !== 'POST') {
            return next.handle();
        }
        const headerKey = String(req.headers?.['idempotency-key'] || '').trim();
        const bodyKey = String(req.body?.clientRequestId || '').trim();
        if (headerKey && bodyKey && headerKey !== bodyKey) {
            throw new common_1.BadRequestException('Idempotency-Key header and clientRequestId body field differ');
        }
        const key = headerKey || bodyKey;
        if (!key)
            return next.handle();
        if (!KEY_PATTERN.test(key)) {
            throw new common_1.BadRequestException('Idempotency key must be 1-128 chars of [A-Za-z0-9._:-]');
        }
        const route = `${req.method} ${req.route?.path || req.url?.split('?')[0] || ''}`;
        const scopeId = req.body?.kioskId ||
            req.body?.orderId ||
            req.params?.orderId ||
            req.params?.token ||
            req.body?.token ||
            '';
        const scope = `${route}|${scopeId}`;
        const { clientRequestId: _omit, ...payload } = req.body || {};
        const uploads = uploadedFiles(req);
        const digests = await Promise.all(uploads.map(fileDigest));
        const digest = digests.length > 1 ? digests : (digests[0] ?? null);
        const requestHash = crypto
            .createHash('sha256')
            .update(stableStringify({ params: req.params || {}, payload, file: digest }))
            .digest('hex');
        const existing = await this.lookup(scope, key);
        if (existing) {
            if (existing.requestHash !== requestHash) {
                throw new common_1.ConflictException({
                    code: 'IDEMPOTENCY_KEY_REUSED',
                    message: 'This idempotency key was already used with a different payload',
                });
            }
            if (existing.status === 'PENDING') {
                throw new common_1.ConflictException({
                    code: 'IDEMPOTENCY_IN_PROGRESS',
                    retryable: true,
                    message: 'The original request is still being processed; retry shortly',
                });
            }
            for (const f of uploads) {
                if (f.path)
                    fs.promises.unlink(f.path).catch(() => null);
            }
            req.idempotencyReplay = true;
            return (0, rxjs_1.of)(existing.responseJson);
        }
        const claimed = await this.claim(scope, key, requestHash);
        if (!claimed) {
            const raced = await this.lookup(scope, key);
            if (raced && raced.requestHash !== requestHash) {
                throw new common_1.ConflictException({
                    code: 'IDEMPOTENCY_KEY_REUSED',
                    message: 'This idempotency key was already used with a different payload',
                });
            }
            if (raced?.status === 'COMPLETED') {
                req.idempotencyReplay = true;
                return (0, rxjs_1.of)(raced.responseJson);
            }
            throw new common_1.ConflictException({
                code: 'IDEMPOTENCY_IN_PROGRESS',
                retryable: true,
                message: 'The original request is still being processed; retry shortly',
            });
        }
        try {
            const result = await (0, rxjs_1.lastValueFrom)(next.handle());
            await this.complete(scope, key, result);
            return (0, rxjs_1.of)(result);
        }
        catch (err) {
            await this.release(scope, key).catch(() => null);
            throw err;
        }
    }
    async lookup(scope, key) {
        const delegate = this.delegate();
        if (!delegate)
            return this.memoryLookup(scope, key);
        try {
            const row = await delegate.findUnique({
                where: { scope_key: { scope, key } },
            });
            if (!row)
                return null;
            if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) {
                await delegate
                    .delete({ where: { scope_key: { scope, key } } })
                    .catch(() => null);
                return null;
            }
            return {
                requestHash: row.requestHash,
                status: row.status,
                responseJson: row.responseJson,
                expiresAt: row.expiresAt ? new Date(row.expiresAt).getTime() : 0,
            };
        }
        catch (err) {
            if (isMissingTableError(err))
                return this.memoryLookup(scope, key);
            throw new common_1.ServiceUnavailableException({
                code: 'IDEMPOTENCY_UNAVAILABLE',
                retryable: true,
                message: 'Order service is temporarily unavailable; please retry',
            });
        }
    }
    memoryLookup(scope, key) {
        const id = `${scope}\n${key}`;
        const rec = memoryStore.get(id);
        if (!rec)
            return null;
        if (rec.expiresAt < Date.now()) {
            memoryStore.delete(id);
            return null;
        }
        return rec;
    }
    async claim(scope, key, requestHash) {
        const expiresAt = new Date(Date.now() + TTL_MS);
        const delegate = this.delegate();
        if (!delegate) {
            const id = `${scope}\n${key}`;
            if (memoryStore.has(id))
                return false;
            memoryStore.set(id, {
                requestHash,
                status: 'PENDING',
                expiresAt: expiresAt.getTime(),
            });
            return true;
        }
        try {
            await delegate.create({
                data: { scope, key, requestHash, status: 'PENDING', expiresAt },
            });
            return true;
        }
        catch (err) {
            if (err?.code === 'P2002')
                return false;
            if (isMissingTableError(err)) {
                const id = `${scope}\n${key}`;
                if (memoryStore.has(id))
                    return false;
                memoryStore.set(id, {
                    requestHash,
                    status: 'PENDING',
                    expiresAt: expiresAt.getTime(),
                });
                return true;
            }
            throw new common_1.ServiceUnavailableException({
                code: 'IDEMPOTENCY_UNAVAILABLE',
                retryable: true,
                message: 'Order service is temporarily unavailable; please retry',
            });
        }
    }
    async complete(scope, key, result) {
        const responseJson = result === undefined ? null : JSON.parse(JSON.stringify(result));
        const delegate = this.delegate();
        if (!delegate) {
            const rec = memoryStore.get(`${scope}\n${key}`);
            if (rec) {
                rec.status = 'COMPLETED';
                rec.responseJson = responseJson;
            }
            return;
        }
        try {
            await delegate.update({
                where: { scope_key: { scope, key } },
                data: { status: 'COMPLETED', responseJson },
            });
        }
        catch (err) {
            if (isMissingTableError(err)) {
                const rec = memoryStore.get(`${scope}\n${key}`);
                if (rec) {
                    rec.status = 'COMPLETED';
                    rec.responseJson = responseJson;
                }
                return;
            }
            await this.release(scope, key).catch(() => null);
        }
    }
    async release(scope, key) {
        memoryStore.delete(`${scope}\n${key}`);
        const delegate = this.delegate();
        if (!delegate)
            return;
        await delegate
            .delete({ where: { scope_key: { scope, key } } })
            .catch(() => null);
    }
};
exports.IdempotencyInterceptor = IdempotencyInterceptor;
exports.IdempotencyInterceptor = IdempotencyInterceptor = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], IdempotencyInterceptor);
//# sourceMappingURL=idempotency.interceptor.js.map