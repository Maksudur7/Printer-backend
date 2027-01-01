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
exports.PhotoStudioController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const multer_1 = require("multer");
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const photo_studio_service_1 = require("./photo-studio.service");
const throttler_1 = require("@nestjs/throttler");
const client_ip_1 = require("../../common/client-ip");
const create_photo_job_dto_1 = require("./dto/create-photo-job.dto");
const reprint_photo_job_dto_1 = require("./dto/reprint-photo-job.dto");
const update_settings_dto_1 = require("./dto/update-settings.dto");
const kiosk_auth_guard_1 = require("../../shared/guards/kiosk-auth.guard");
const image_upload_util_1 = require("../../common/utils/image-upload.util");
const idempotency_interceptor_1 = require("../../common/idempotency.interceptor");
const client_ip_2 = require("../../common/client-ip");
const order_access_1 = require("../../shared/guards/order-access");
const photoFileFilter = (req, file, cb) => {
    if (!(0, image_upload_util_1.isAcceptedPhotoUpload)(file)) {
        return cb(new common_1.BadRequestException('শুধুমাত্র JPG, JPEG, PNG, WEBP, BMP, HEIC/HEIF ফাইল গ্রহণযোগ্য'), false);
    }
    cb(null, true);
};
const stagingUploadDir = path.resolve(process.cwd(), 'uploads', 'staging');
fs.mkdirSync(stagingUploadDir, { recursive: true });
let PhotoStudioController = class PhotoStudioController {
    photoStudioService;
    constructor(photoStudioService) {
        this.photoStudioService = photoStudioService;
    }
    async upload(file, dto) {
        return (0, order_access_1.withOrderKey)(await this.photoStudioService.createPhotoJob(dto, file));
    }
    async uploadOutput(jobId, file, kind, needsReview, req) {
        return this.photoStudioService.uploadStudioOutput(jobId, req.kiosk?.deviceId, file, kind || 'sheet', needsReview === undefined ? undefined : needsReview === 'true');
    }
    async listNeedsReview(req) {
        return this.photoStudioService.listNeedsReview(req.kiosk?.deviceId);
    }
    async approveReviewJob(jobId, req) {
        return this.photoStudioService.approveReviewJob(jobId, req.kiosk?.deviceId);
    }
    async touchUp(jobId, file, req) {
        return this.photoStudioService.touchUp(jobId, file, req.kiosk?.deviceId);
    }
    async rejectReviewJob(jobId, reason, req) {
        return this.photoStudioService.rejectReviewJob(jobId, req.kiosk?.deviceId, typeof reason === 'string' ? reason.slice(0, 500) : undefined);
    }
    async triggerProcess(jobId) {
        return this.photoStudioService.triggerProcessing(jobId);
    }
    async getJobById(jobId) {
        return this.photoStudioService.findByIdPublic(jobId);
    }
    async getJobByToken(token) {
        return this.photoStudioService.findByToken(token);
    }
    async reprint(token, dto) {
        return (0, order_access_1.withOrderKey)(await this.photoStudioService.reprint(token, dto));
    }
    async updateSettings(jobId, dto) {
        return this.photoStudioService.updateSettings(jobId, dto);
    }
    async aiHealth() {
        return this.photoStudioService.getAiVisionHealth();
    }
    async aiProcess(file, res, bg_color_hex, backdrop_style, suit_type, target_width_px, target_height_px, auto_retouch, brightness, contrast, warmth, sharpness, response_format, preset, photo_type, copies, paper, include_debug, kioskId, deviceId) {
        const result = await this.photoStudioService.processPortraitViaAiDetailed(file, {
            bg_color_hex,
            backdrop_style,
            suit_type,
            target_width_px,
            target_height_px,
            auto_retouch,
            brightness,
            contrast,
            warmth,
            sharpness,
            response_format,
            preset,
            photo_type,
            copies,
            paper,
            include_debug,
            kioskId: kioskId || deviceId,
        });
        for (const [k, v] of Object.entries(result.headers)) {
            if (v)
                res.setHeader(k, v);
        }
        if (result.json) {
            res.json(result.json);
            return;
        }
        res.setHeader('Content-Type', result.contentType || 'image/jpeg');
        res.send(result.buffer);
    }
    async detectFace(file) {
        return this.photoStudioService.detectFace(file);
    }
    async composeSheet(file, layoutJson, drawBorder) {
        const shouldDrawBorder = drawBorder !== 'false';
        return this.photoStudioService.composePrintSheet(file, layoutJson, shouldDrawBorder);
    }
};
exports.PhotoStudioController = PhotoStudioController;
__decorate([
    (0, throttler_1.Throttle)(client_ip_1.CUSTOMER_STEP),
    (0, common_1.Post)('upload'),
    (0, common_1.HttpCode)(common_1.HttpStatus.CREATED),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('image', {
        storage: (0, multer_1.diskStorage)({
            destination: stagingUploadDir,
            filename: (req, file, cb) => {
                const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
                const rawExt = path.extname(file.originalname || '').toLowerCase();
                const ext = ['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.heic', '.heif']
                    .includes(rawExt) ? rawExt : '.jpg';
                cb(null, `photo_stage_${uniqueSuffix}${ext}`);
            },
        }),
        fileFilter: photoFileFilter,
        limits: {
            fileSize: 20 * 1024 * 1024,
            fieldSize: 15 * 1024 * 1024,
        },
    }), idempotency_interceptor_1.IdempotencyInterceptor),
    __param(0, (0, common_1.UploadedFile)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, create_photo_job_dto_1.CreatePhotoJobDto]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "upload", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskAuthGuard),
    (0, common_1.Post)('job/:jobId/output'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', { limits: { fileSize: 25 * 1024 * 1024 } })),
    __param(0, (0, common_1.Param)('jobId')),
    __param(1, (0, common_1.UploadedFile)()),
    __param(2, (0, common_1.Body)('kind')),
    __param(3, (0, common_1.Body)('needsReview')),
    __param(4, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object, Object]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "uploadOutput", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, common_1.Get)('review'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "listNeedsReview", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, common_1.Post)('review/:jobId/approve'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Param)('jobId')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "approveReviewJob", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, common_1.Post)('review/:jobId/touch-up'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('image', {
        limits: { fileSize: 12 * 1024 * 1024 },
    })),
    __param(0, (0, common_1.Param)('jobId')),
    __param(1, (0, common_1.UploadedFile)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "touchUp", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, common_1.Post)('review/:jobId/reject'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Param)('jobId')),
    __param(1, (0, common_1.Body)('reason')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "rejectReviewJob", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.Post)('process/:jobId'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Param)('jobId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "triggerProcess", null);
__decorate([
    (0, common_1.UseGuards)(order_access_1.OrderAccessGuard),
    (0, common_1.Get)('job/:jobId'),
    __param(0, (0, common_1.Param)('jobId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "getJobById", null);
__decorate([
    (0, common_1.Get)('token/:token'),
    __param(0, (0, common_1.Param)('token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "getJobByToken", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.Post)('reprint/:token'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Param)('token')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, reprint_photo_job_dto_1.ReprintPhotoJobDto]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "reprint", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 20, ttl: 60000 } }),
    (0, common_1.UseGuards)(order_access_1.OrderAccessGuard),
    (0, common_1.Patch)('settings/:jobId'),
    __param(0, (0, common_1.Param)('jobId')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, update_settings_dto_1.UpdateSettingsDto]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "updateSettings", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 30, ttl: 60000 } }),
    (0, common_1.Get)('ai-health'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "aiHealth", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: () => (0, client_ip_2.aiRatePerMinute)(), ttl: 60000 } }),
    (0, common_1.Post)('ai-process'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', {
        limits: { fileSize: 12 * 1024 * 1024 },
        fileFilter: photoFileFilter,
    })),
    __param(0, (0, common_1.UploadedFile)()),
    __param(1, (0, common_1.Res)()),
    __param(2, (0, common_1.Body)('bg_color_hex')),
    __param(3, (0, common_1.Body)('backdrop_style')),
    __param(4, (0, common_1.Body)('suit_type')),
    __param(5, (0, common_1.Body)('target_width_px')),
    __param(6, (0, common_1.Body)('target_height_px')),
    __param(7, (0, common_1.Body)('auto_retouch')),
    __param(8, (0, common_1.Body)('brightness')),
    __param(9, (0, common_1.Body)('contrast')),
    __param(10, (0, common_1.Body)('warmth')),
    __param(11, (0, common_1.Body)('sharpness')),
    __param(12, (0, common_1.Body)('response_format')),
    __param(13, (0, common_1.Body)('preset')),
    __param(14, (0, common_1.Body)('photo_type')),
    __param(15, (0, common_1.Body)('copies')),
    __param(16, (0, common_1.Body)('paper')),
    __param(17, (0, common_1.Body)('include_debug')),
    __param(18, (0, common_1.Body)('kioskId')),
    __param(19, (0, common_1.Body)('deviceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, String, String, String, String, String, String, String, String, String, String, String, String, String, String, String, String, String, String]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "aiProcess", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 20, ttl: 60000 } }),
    (0, common_1.Post)('detect-face'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('image', {
        limits: { fileSize: 15 * 1024 * 1024 },
        fileFilter: photoFileFilter,
    })),
    __param(0, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "detectFace", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.Post)('compose-sheet'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('photo', {
        limits: { fileSize: 25 * 1024 * 1024 },
        fileFilter: photoFileFilter,
    })),
    __param(0, (0, common_1.UploadedFile)()),
    __param(1, (0, common_1.Body)('layout')),
    __param(2, (0, common_1.Body)('drawBorder')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], PhotoStudioController.prototype, "composeSheet", null);
exports.PhotoStudioController = PhotoStudioController = __decorate([
    (0, common_1.Controller)('v1/photo-studio'),
    __metadata("design:paramtypes", [photo_studio_service_1.PhotoStudioService])
], PhotoStudioController);
//# sourceMappingURL=photo-studio.controller.js.map