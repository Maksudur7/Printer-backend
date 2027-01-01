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
var OrderController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderController = void 0;
const platform_express_1 = require("@nestjs/platform-express");
const order_service_1 = require("./order.service");
const multer_1 = require("multer");
const path_1 = require("path");
const common_1 = require("@nestjs/common");
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const update_order_dto_1 = require("./dto/update-order.dto");
const jwt_auth_guard_1 = require("../../shared/guards/jwt-auth.guard");
const roles_guard_1 = require("../../shared/guards/roles.guard");
const kiosk_auth_guard_1 = require("../../shared/guards/kiosk-auth.guard");
const throttler_1 = require("@nestjs/throttler");
const client_ip_1 = require("../../common/client-ip");
const image_upload_util_1 = require("../../common/utils/image-upload.util");
const idempotency_interceptor_1 = require("../../common/idempotency.interceptor");
const print_document_1 = require("./print-document");
const word_to_pdf_1 = require("./word-to-pdf");
const order_access_1 = require("../../shared/guards/order-access");
let OrderController = OrderController_1 = class OrderController {
    orderService;
    logger = new common_1.Logger(OrderController_1.name);
    constructor(orderService) {
        this.orderService = orderService;
    }
    async downloadFile(filename, req, res) {
        try {
            const safeFilename = path.basename(filename);
            await this.orderService.assertDownloadAllowed(safeFilename, {
                kioskDeviceId: req.kiosk?.deviceId,
                isAdmin: !!req.user,
            });
            const uploadsDir = path.resolve(process.cwd(), 'uploads');
            const resolvedPath = path.resolve(uploadsDir, safeFilename);
            if (!resolvedPath.startsWith(uploadsDir + path.sep) && resolvedPath !== uploadsDir) {
                return res.status(403).json({ message: 'Access denied' });
            }
            if (!fs.existsSync(resolvedPath)) {
                this.logger.error(`File not found: ${resolvedPath}`);
                return res.status(404).json({ message: 'File not found' });
            }
            return res.download(resolvedPath, safeFilename, (err) => {
                if (err) {
                    this.logger.error(`Download stream error: ${err.message}`);
                    if (!res.headersSent) {
                        res.status(500).send({ message: 'Error downloading file' });
                    }
                }
            });
        }
        catch (error) {
            if (error instanceof common_1.HttpException) {
                return res.status(error.getStatus()).json(error.getResponse());
            }
            this.logger.error(`Controller error in downloadFile: ${error}`);
            return res.status(500).json({ message: 'Internal server error' });
        }
    }
    async create(uploads, body) {
        const [file, ...extra] = [...(uploads?.file ?? []), ...(uploads?.files ?? [])];
        const order = await this.orderService.createOrder(body, file, extra);
        return (0, order_access_1.withOrderKey)(order, order?.id);
    }
    async wordToPdf(file, kioskId) {
        const pdf = await this.orderService.wordToPdf(file, kioskId);
        return { pdf: pdf.toString('base64') };
    }
    async getPending(kioskId) {
        return await this.orderService.getPendingOrders(kioskId);
    }
    async findAll(page, limit) {
        const pageNum = page ? parseInt(page, 10) : 1;
        const limitNum = limit ? parseInt(limit, 10) : 50;
        return await this.orderService.findAll(pageNum, limitNum);
    }
    async findOne(id) {
        return await this.orderService.findOne(id);
    }
    async update(id, updateOrderDto) {
        return await this.orderService.update(id, updateOrderDto);
    }
    async remove(id) {
        return await this.orderService.remove(id);
    }
};
exports.OrderController = OrderController;
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, common_1.Get)('download/:filename'),
    __param(0, (0, common_1.Param)('filename')),
    __param(1, (0, common_1.Req)()),
    __param(2, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "downloadFile", null);
__decorate([
    (0, throttler_1.Throttle)(client_ip_1.CUSTOMER_STEP),
    (0, common_1.Post)('upload'),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileFieldsInterceptor)([
        { name: 'file', maxCount: 1 },
        { name: 'files', maxCount: print_document_1.MAX_ORDER_FILES - 1 },
    ], {
        storage: (0, multer_1.diskStorage)({
            destination: process.env.VERCEL ? '/tmp' : './uploads',
            filename: (req, file, cb) => {
                const randomName = require('crypto').randomBytes(16).toString('hex');
                const ext = (0, path_1.extname)(file.originalname || '').toLowerCase();
                const safeExt = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp',
                    '.tif', '.tiff', '.doc', '.docx', '.heic', '.heif'].includes(ext) ? ext : '.bin';
                cb(null, `${randomName}${safeExt}`);
            },
        }),
        limits: { fileSize: 50 * 1024 * 1024 },
        fileFilter: (req, file, cb) => {
            if (!(0, image_upload_util_1.isAcceptedPrintUpload)(file)) {
                return cb(new common_1.BadRequestException('Only PDF, Word, and Image files allowed (including HEIC/HEIF)'), false);
            }
            cb(null, true);
        },
    }), idempotency_interceptor_1.IdempotencyInterceptor),
    __param(0, (0, common_1.UploadedFiles)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "create", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.Post)('word-to-pdf'),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', { limits: { fileSize: word_to_pdf_1.MAX_WORD_BYTES } })),
    __param(0, (0, common_1.UploadedFile)()),
    __param(1, (0, common_1.Body)('kioskId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "wordToPdf", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskAuthGuard),
    (0, common_1.Get)('pending/:kioskId'),
    __param(0, (0, common_1.Param)('kioskId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "getPending", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)(),
    __param(0, (0, common_1.Query)('page')),
    __param(1, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "findAll", null);
__decorate([
    (0, common_1.UseGuards)(order_access_1.OrderAccessGuard),
    (0, common_1.Get)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "findOne", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Patch)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, update_order_dto_1.UpdateOrderDto]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "update", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Delete)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], OrderController.prototype, "remove", null);
exports.OrderController = OrderController = OrderController_1 = __decorate([
    (0, common_1.Controller)('v1/order'),
    __metadata("design:paramtypes", [order_service_1.OrderService])
], OrderController);
//# sourceMappingURL=order.controller.js.map