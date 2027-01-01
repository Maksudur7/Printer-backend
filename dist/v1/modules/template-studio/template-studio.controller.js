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
exports.TemplateStudioController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const throttler_1 = require("@nestjs/throttler");
const client_ip_1 = require("../../common/client-ip");
const kiosk_auth_guard_1 = require("../../shared/guards/kiosk-auth.guard");
const template_studio_service_1 = require("./template-studio.service");
const create_template_job_dto_1 = require("./dto/create-template-job.dto");
const idempotency_interceptor_1 = require("../../common/idempotency.interceptor");
const order_access_1 = require("../../shared/guards/order-access");
let TemplateStudioController = class TemplateStudioController {
    templateStudioService;
    constructor(templateStudioService) {
        this.templateStudioService = templateStudioService;
    }
    async createJob(dto) {
        return (0, order_access_1.withOrderKey)(await this.templateStudioService.createTemplateJob(dto));
    }
    async uploadOutput(jobId, file, kind, req) {
        return this.templateStudioService.uploadOutput(jobId, req.kiosk?.deviceId, file, kind || 'output');
    }
    async renderJob(jobId, req) {
        return this.templateStudioService.triggerRender(jobId, req.kiosk?.deviceId);
    }
    async getByToken(token) {
        return this.templateStudioService.findByToken(token);
    }
    async getById(jobId) {
        return this.templateStudioService.findByIdPublic(jobId);
    }
    async reprint(token, dto) {
        return (0, order_access_1.withOrderKey)(await this.templateStudioService.reprint(token, dto));
    }
};
exports.TemplateStudioController = TemplateStudioController;
__decorate([
    (0, throttler_1.Throttle)(client_ip_1.CUSTOMER_STEP),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.Post)('jobs'),
    (0, common_1.HttpCode)(common_1.HttpStatus.CREATED),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [create_template_job_dto_1.CreateTemplateJobDto]),
    __metadata("design:returntype", Promise)
], TemplateStudioController.prototype, "createJob", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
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
], TemplateStudioController.prototype, "uploadOutput", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.Post)('render/:jobId'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Param)('jobId')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], TemplateStudioController.prototype, "renderJob", null);
__decorate([
    (0, common_1.Get)('token/:token'),
    __param(0, (0, common_1.Param)('token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], TemplateStudioController.prototype, "getByToken", null);
__decorate([
    (0, common_1.UseGuards)(order_access_1.OrderAccessGuard),
    (0, common_1.Get)('job/:jobId'),
    __param(0, (0, common_1.Param)('jobId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], TemplateStudioController.prototype, "getById", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.Post)('reprint/:token'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Param)('token')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, create_template_job_dto_1.ReprintTemplateJobDto]),
    __metadata("design:returntype", Promise)
], TemplateStudioController.prototype, "reprint", null);
exports.TemplateStudioController = TemplateStudioController = __decorate([
    (0, common_1.Controller)('v1/template-studio'),
    __metadata("design:paramtypes", [template_studio_service_1.TemplateStudioService])
], TemplateStudioController);
//# sourceMappingURL=template-studio.controller.js.map