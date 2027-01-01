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
exports.generateUniqueToken = exports.SERVICE_TOKEN_PATTERN = exports.TOKEN_RANDOM_LENGTH = void 0;
exports.normalizeServiceToken = normalizeServiceToken;
exports.isServiceToken = isServiceToken;
exports.generateServiceToken = generateServiceToken;
exports.generateGuaranteedUniqueToken = generateGuaranteedUniqueToken;
const crypto = __importStar(require("crypto"));
const SAFE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
function getCryptoRandomString(length = 8) {
    const limit = 256 - (256 % SAFE_CHARS.length);
    let result = '';
    while (result.length < length) {
        for (const byte of crypto.randomBytes(length)) {
            if (byte >= limit)
                continue;
            result += SAFE_CHARS[byte % SAFE_CHARS.length];
            if (result.length === length)
                break;
        }
    }
    return result;
}
exports.TOKEN_RANDOM_LENGTH = 8;
function normalizeServiceToken(raw) {
    return String(raw ?? '').replace(/\s+/g, '').toUpperCase();
}
exports.SERVICE_TOKEN_PATTERN = /^(PH|DS|DC|TP|PR)-\d{8}-([A-Z2-9]{4}|[A-Z2-9]{8})$/;
function isServiceToken(raw) {
    return exports.SERVICE_TOKEN_PATTERN.test(normalizeServiceToken(raw));
}
function generateServiceToken(prefix) {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const dateSegment = `${year}${month}${day}`;
    const randomSegment = getCryptoRandomString(exports.TOKEN_RANDOM_LENGTH);
    return `${prefix}-${dateSegment}-${randomSegment}`;
}
async function generateGuaranteedUniqueToken(prefix, checkExistenceFn, maxRetries = 5) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        const candidate = generateServiceToken(prefix);
        const exists = await checkExistenceFn(candidate);
        if (!exists) {
            return candidate;
        }
    }
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
    return `${prefix}-${dateStr}-${getCryptoRandomString(12)}`;
}
exports.generateUniqueToken = generateGuaranteedUniqueToken;
//# sourceMappingURL=token.util.js.map