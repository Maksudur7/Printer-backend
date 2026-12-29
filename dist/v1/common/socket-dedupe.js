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
Object.defineProperty(exports, "__esModule", { value: true });
exports.clearSocketDedupeMemoryStore = clearSocketDedupeMemoryStore;
exports.socketEventKey = socketEventKey;
exports.isDuplicateSocketEvent = isDuplicateSocketEvent;
const crypto = __importStar(require("crypto"));
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_MEMORY = 10000;
const memoryStore = new Map();
function clearSocketDedupeMemoryStore() {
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
function socketEventKey(deviceId, event, data) {
    const provided = String(data?.idempotencyKey || '').trim();
    if (provided && KEY_PATTERN.test(provided))
        return provided;
    const ident = data?.orderId || data?.jobId || data?.token || data?.id;
    if (!ident)
        return null;
    const discriminator = data?.status || '';
    const digest = crypto
        .createHash('sha256')
        .update(`${deviceId}|${event}|${ident}|${discriminator}`)
        .digest('hex');
    return `${event}:${digest.slice(0, 32)}`;
}
function payloadHash(data) {
    const { idempotencyKey, ...rest } = data || {};
    return crypto
        .createHash('sha256')
        .update(stableStringify(rest))
        .digest('hex');
}
function memoryClaim(scopeKey, hash) {
    const now = Date.now();
    const existing = memoryStore.get(scopeKey);
    if (existing && existing.expiresAt > now && existing.hash === hash) {
        return true;
    }
    if (memoryStore.size >= MAX_MEMORY) {
        for (const [k, v] of memoryStore) {
            if (v.expiresAt <= now)
                memoryStore.delete(k);
        }
        while (memoryStore.size >= MAX_MEMORY) {
            const oldest = memoryStore.keys().next().value;
            if (oldest === undefined)
                break;
            memoryStore.delete(oldest);
        }
    }
    memoryStore.set(scopeKey, { hash, expiresAt: now + TTL_MS });
    return false;
}
async function isDuplicateSocketEvent(prisma, deviceId, event, data) {
    if (!deviceId || !data || typeof data !== 'object')
        return false;
    const key = socketEventKey(deviceId, event, data);
    if (!key)
        return false;
    const scope = `socket:${deviceId}:${event}`;
    const hash = payloadHash(data);
    const delegate = prisma?.idempotencyRecord;
    if (!delegate?.create || !delegate?.findUnique) {
        return memoryClaim(`${scope}|${key}`, hash);
    }
    try {
        await delegate.create({
            data: {
                scope,
                key,
                requestHash: hash,
                status: 'COMPLETED',
                expiresAt: new Date(Date.now() + TTL_MS),
            },
        });
        return false;
    }
    catch (err) {
        if (err?.code !== 'P2002') {
            return memoryClaim(`${scope}|${key}`, hash);
        }
    }
    const existing = await delegate
        .findUnique({ where: { scope_key: { scope, key } } })
        .catch(() => null);
    if (!existing)
        return memoryClaim(`${scope}|${key}`, hash);
    if (existing.expiresAt && new Date(existing.expiresAt).getTime() <= Date.now()) {
        await delegate
            .update({
            where: { scope_key: { scope, key } },
            data: {
                requestHash: hash,
                expiresAt: new Date(Date.now() + TTL_MS),
            },
        })
            .catch(() => null);
        return false;
    }
    if (existing.requestHash === hash)
        return true;
    await delegate
        .update({
        where: { scope_key: { scope, key } },
        data: { requestHash: hash, expiresAt: new Date(Date.now() + TTL_MS) },
    })
        .catch(() => null);
    return false;
}
//# sourceMappingURL=socket-dedupe.js.map