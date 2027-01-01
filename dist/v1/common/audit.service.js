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
var AuditService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuditService = void 0;
exports.sanitizeAuditDetails = sanitizeAuditDetails;
exports.deriveAuditAction = deriveAuditAction;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../shared/prisma/prisma.service");
const SENSITIVE_KEY = /password|passwd|secret|token|authorization|pin|api[-_]?key|wifi/i;
const BULK_KEY = /^(body|html|style|designData|docData|values|file|image|data)$/i;
function sanitizeAuditDetails(value, depth = 0) {
    if (value === null || value === undefined)
        return value ?? null;
    if (typeof value === 'number' || typeof value === 'boolean')
        return value;
    if (typeof value === 'string') {
        return value.length > 200 ? `${value.slice(0, 200)}…` : value;
    }
    if (Array.isArray(value)) {
        if (depth >= 2)
            return `[${value.length} items]`;
        return value.slice(0, 20).map((v) => sanitizeAuditDetails(v, depth + 1));
    }
    if (typeof value === 'object') {
        if (depth >= 2)
            return '[object]';
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            if (SENSITIVE_KEY.test(k))
                out[k] = '[redacted]';
            else if (BULK_KEY.test(k)) {
                out[k] =
                    typeof v === 'string' ? `[${v.length} chars]` : '[omitted]';
            }
            else
                out[k] = sanitizeAuditDetails(v, depth + 1);
        }
        return out;
    }
    return String(value);
}
const ID_LIKE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Z]{2}-\d{8}-\w+|\d+)$/i;
function deriveAuditAction(method, path) {
    const segments = String(path || '')
        .split('?')[0]
        .split('/')
        .filter(Boolean)
        .filter((s) => s !== 'v1');
    const resource = segments[0] || 'root';
    const words = segments
        .slice(1)
        .filter((s) => !ID_LIKE.test(s) && s.length <= 40)
        .slice(0, 2);
    const verb = method === 'POST'
        ? 'create'
        : method === 'DELETE'
            ? 'delete'
            : method === 'PATCH' || method === 'PUT'
                ? 'update'
                : method.toLowerCase();
    const last = words[words.length - 1];
    if (last &&
        /^(logout|login|approve|reject|lock|unlock|cash-confirm|revoke-sessions|reset-link|change-password|forgot-password|reset-password|manual-confirm|duplicate|import|export|erase|restore|reprint|retry|rotate)$/.test(last)) {
        return [resource, ...words].join('.');
    }
    return [resource, ...words, verb].join('.');
}
let AuditService = AuditService_1 = class AuditService {
    prisma;
    logger = new common_1.Logger(AuditService_1.name);
    warned = false;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async log(entry) {
        const db = this.prisma;
        if (!db?.adminAuditLog?.create)
            return;
        try {
            await db.adminAuditLog.create({
                data: {
                    actorId: entry.actorId ?? null,
                    actorEmail: entry.actorEmail ?? null,
                    actorRole: entry.actorRole ?? null,
                    action: String(entry.action).slice(0, 120),
                    method: entry.method ?? null,
                    path: entry.path ? String(entry.path).slice(0, 500) : null,
                    targetType: entry.targetType ?? null,
                    targetId: entry.targetId
                        ? String(entry.targetId).slice(0, 200)
                        : null,
                    statusCode: entry.statusCode ?? null,
                    ip: entry.ip ? String(entry.ip).slice(0, 64) : null,
                    details: entry.details === undefined
                        ? null
                        : sanitizeAuditDetails(entry.details),
                },
            });
        }
        catch (err) {
            if (!this.warned) {
                this.warned = true;
                this.logger.warn(`Admin audit log write failed (migration applied?): ${err?.message}`);
            }
        }
    }
    async list(opts) {
        const limit = Math.min(200, Math.max(1, Math.floor(Number(opts.limit)) || 50));
        const offset = Math.max(0, Math.floor(Number(opts.offset)) || 0);
        const where = {};
        if (opts.action?.trim()) {
            where.action = { contains: opts.action.trim(), mode: 'insensitive' };
        }
        const db = this.prisma;
        const [total, entries] = await Promise.all([
            db.adminAuditLog.count({ where }),
            db.adminAuditLog.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: offset,
                take: limit,
            }),
        ]);
        return { total, limit, offset, entries };
    }
};
exports.AuditService = AuditService;
exports.AuditService = AuditService = AuditService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], AuditService);
//# sourceMappingURL=audit.service.js.map