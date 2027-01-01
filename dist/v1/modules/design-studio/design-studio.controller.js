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
exports.DesignStudioController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const throttler_1 = require("@nestjs/throttler");
const client_ip_1 = require("../../common/client-ip");
const kiosk_auth_guard_1 = require("../../shared/guards/kiosk-auth.guard");
const design_studio_service_1 = require("./design-studio.service");
const create_design_job_dto_1 = require("./dto/create-design-job.dto");
const reprint_design_job_dto_1 = require("./dto/reprint-design-job.dto");
const idempotency_interceptor_1 = require("../../common/idempotency.interceptor");
const order_access_1 = require("../../shared/guards/order-access");
let DesignStudioController = class DesignStudioController {
    designStudioService;
    constructor(designStudioService) {
        this.designStudioService = designStudioService;
    }
    async createJob(dto) {
        return (0, order_access_1.withOrderKey)(await this.designStudioService.createDesignJob(dto));
    }
    async uploadOutput(jobId, file, kind, req) {
        return this.designStudioService.uploadOutput(jobId, req.kiosk?.deviceId, file, kind);
    }
    async renderJob(jobId) {
        return this.designStudioService.triggerRender(jobId);
    }
    async getByToken(token) {
        return this.designStudioService.findByToken(token);
    }
    async getById(jobId) {
        return this.designStudioService.findByIdPublic(jobId);
    }
    async reprint(token, dto) {
        return (0, order_access_1.withOrderKey)(await this.designStudioService.reprint(token, dto));
    }
    async getTemplates() {
        return this.designStudioService.getTemplates();
    }
};
exports.DesignStudioController = DesignStudioController;
__decorate([
    (0, throttler_1.Throttle)(client_ip_1.CUSTOMER_STEP),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.Post)('jobs'),
    (0, common_1.HttpCode)(common_1.HttpStatus.CREATED),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [create_design_job_dto_1.CreateDesignJobDto]),
    __metadata("design:returntype", Promise)
], DesignStudioController.prototype, "createJob", null);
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
], DesignStudioController.prototype, "uploadOutput", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.Post)('render/:jobId'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Param)('jobId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], DesignStudioController.prototype, "renderJob", null);
__decorate([
    (0, common_1.Get)('token/:token'),
    __param(0, (0, common_1.Param)('token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], DesignStudioController.prototype, "getByToken", null);
__decorate([
    (0, common_1.UseGuards)(order_access_1.OrderAccessGuard),
    (0, common_1.Get)('job/:jobId'),
    __param(0, (0, common_1.Param)('jobId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], DesignStudioController.prototype, "getById", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.Post)('reprint/:token'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Param)('token')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, reprint_design_job_dto_1.ReprintDesignJobDto]),
    __metadata("design:returntype", Promise)
], DesignStudioController.prototype, "reprint", null);
__decorate([
    (0, common_1.Get)('templates'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], DesignStudioController.prototype, "getTemplates", null);
exports.DesignStudioController = DesignStudioController = __decorate([
    (0, common_1.Controller)('v1/design-studio'),
    __metadata("design:paramtypes", [design_studio_service_1.DesignStudioService])
], DesignStudioController);
//# sourceMappingURL=design-studio.controller.js.map