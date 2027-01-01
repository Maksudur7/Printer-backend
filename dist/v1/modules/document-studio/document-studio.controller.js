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
Object.defineProperty(exports, "__esModule", { value: true });
exports.DocumentStudioController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const throttler_1 = require("@nestjs/throttler");
const client_ip_1 = require("../../common/client-ip");
const kiosk_auth_guard_1 = require("../../shared/guards/kiosk-auth.guard");
const document_studio_service_1 = require("./document-studio.service");
const create_document_job_dto_1 = require("./dto/create-document-job.dto");
const reprint_document_job_dto_1 = require("./dto/reprint-document-job.dto");
const idempotency_interceptor_1 = require("../../common/idempotency.interceptor");
const order_access_1 = require("../../shared/guards/order-access");
let DocumentStudioController = class DocumentStudioController {
    documentStudioService;
    constructor(documentStudioService) {
        this.documentStudioService = documentStudioService;
    }
    async createJob(dto) {
        return (0, order_access_1.withOrderKey)(await this.documentStudioService.createDocumentJob(dto));
    }
    async uploadOutput(jobId, file, kind, req) {
        return this.documentStudioService.uploadOutput(jobId, req.kiosk?.deviceId, file, kind);
    }
    async renderJob(jobId) {
        return this.documentStudioService.triggerRender(jobId);
    }
    async getByToken(token) {
        return this.documentStudioService.findByToken(token);
    }
    async getById(jobId) {
        return this.documentStudioService.findByIdPublic(jobId);
    }
    async reprint(token, dto) {
        return (0, order_access_1.withOrderKey)(await this.documentStudioService.reprint(token, dto));
    }
    async getTypes() {
        return this.documentStudioService.getTypes();
    }
};
exports.DocumentStudioController = DocumentStudioController;
__decorate([
    (0, throttler_1.Throttle)(client_ip_1.CUSTOMER_STEP),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.Post)('jobs'),
    (0, common_1.HttpCode)(common_1.HttpStatus.CREATED),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [create_document_job_dto_1.CreateDocumentJobDto]),
    __metadata("design:returntype", Promise)
], DocumentStudioController.prototype, "createJob", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskAuthGuard),
    (0, common_1.Post)('job/:jobId/output'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', { limits: { fileSize: 25 * 1024 * 1024 } })),
    __param(0, (0, common_1.Param)('jobId')),
    __param(1, (0, common_1.UploadedFile)()),
    __param(2, (0, common_1.Body)('kind')),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, String, Object]),
    __metadata("design:returntype", Promise)
], DocumentStudioController.prototype, "uploadOutput", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.Post)('render/:jobId'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Param)('jobId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], DocumentStudioController.prototype, "renderJob", null);
__decorate([
    (0, common_1.Get)('token/:token'),
    __param(0, (0, common_1.Param)('token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], DocumentStudioController.prototype, "getByToken", null);
__decorate([
    (0, common_1.UseGuards)(order_access_1.OrderAccessGuard),
    (0, common_1.Get)('job/:jobId'),
    __param(0, (0, common_1.Param)('jobId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], DocumentStudioController.prototype, "getById", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.Post)('reprint/:token'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Param)('token')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, reprint_document_job_dto_1.ReprintDocumentJobDto]),
    __metadata("design:returntype", Promise)
], DocumentStudioController.prototype, "reprint", null);
__decorate([
    (0, common_1.Get)('types'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], DocumentStudioController.prototype, "getTypes", null);
exports.DocumentStudioController = DocumentStudioController = __decorate([
    (0, common_1.Controller)('v1/document-studio'),
    __metadata("design:paramtypes", [document_studio_service_1.DocumentStudioService])
], DocumentStudioController);
//# sourceMappingURL=document-studio.controller.js.map