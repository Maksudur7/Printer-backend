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
exports.FilesController = void 0;
const common_1 = require("@nestjs/common");
const throttler_1 = require("@nestjs/throttler");
const fs = __importStar(require("fs"));
const storage_service_1 = require("./storage.service");
const prisma_service_1 = require("../prisma/prisma.service");
const file_ownership_1 = require("./file-ownership");
let FilesController = class FilesController {
    storage;
    prisma;
    constructor(storage, prisma) {
        this.storage = storage;
        this.prisma = prisma;
    }
    async download(key, exp, sig, scope, deviceId, res) {
        if (!key || !this.storage.verifyLocalSig(key, parseInt(exp, 10), sig, scope)) {
            throw new common_1.ForbiddenException('Invalid or expired download link');
        }
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        const scopeId = String(scope || '').trim();
        if (scopeId) {
            if (deviceId && String(deviceId).trim() !== scopeId) {
                throw new common_1.ForbiddenException('Download link belongs to another shop');
            }
            if (this.prisma) {
                const owner = await (0, file_ownership_1.findFileOwnerKioskId)(this.prisma, key);
                if (owner !== scopeId) {
                    throw new common_1.ForbiddenException('Download link belongs to another shop');
                }
            }
        }
        else if (this.prisma && deviceId) {
            const owner = await (0, file_ownership_1.findFileOwnerKioskId)(this.prisma, key);
            if (owner &&
                owner !== file_ownership_1.TEMPLATE_ASSET_OWNER &&
                (owner === file_ownership_1.AMBIGUOUS_OWNER || owner !== String(deviceId).trim())) {
                throw new common_1.ForbiddenException('File belongs to another shop');
            }
        }
        if (this.storage.s3Configured()) {
            return res.redirect(this.storage.getSignedUrl(key, 900));
        }
        const full = this.storage.localPath(key);
        if (!fs.existsSync(full))
            throw new common_1.NotFoundException('File not found');
        return res.download(full);
    }
};
exports.FilesController = FilesController;
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 60, ttl: 60000 } }),
    (0, common_1.Get)('download'),
    __param(0, (0, common_1.Query)('key')),
    __param(1, (0, common_1.Query)('exp')),
    __param(2, (0, common_1.Query)('sig')),
    __param(3, (0, common_1.Query)('scope')),
    __param(4, (0, common_1.Headers)('x-device-id')),
    __param(5, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String, String, Object]),
    __metadata("design:returntype", Promise)
], FilesController.prototype, "download", null);
exports.FilesController = FilesController = __decorate([
    (0, common_1.Controller)('v1/files'),
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [storage_service_1.StorageService,
        prisma_service_1.PrismaService])
], FilesController);
//# sourceMappingURL=files.controller.js.map