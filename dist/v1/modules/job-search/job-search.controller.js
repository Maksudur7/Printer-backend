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
exports.JobSearchController = void 0;
const common_1 = require("@nestjs/common");
const throttler_1 = require("@nestjs/throttler");
const job_search_service_1 = require("./job-search.service");
const otp_service_1 = require("./otp.service");
const reprint_unified_dto_1 = require("./dto/reprint-unified.dto");
const phone_util_1 = require("../../common/utils/phone.util");
const idempotency_interceptor_1 = require("../../common/idempotency.interceptor");
const order_access_1 = require("../../shared/guards/order-access");
let JobSearchController = class JobSearchController {
    jobSearchService;
    otp;
    constructor(jobSearchService, otp) {
        this.jobSearchService = jobSearchService;
        this.otp = otp;
    }
    async search(query, pin, token, pinHeader) {
        return this.jobSearchService.search(query, { pin: pinHeader || pin, token });
    }
    async searchPost(body, token, pinHeader) {
        const q = body?.q || body?.query;
        if (!q)
            throw new common_1.BadRequestException('q is required');
        return this.jobSearchService.search(q, { pin: pinHeader || body?.pin, token });
    }
    async requestOtp(body) {
        if (!body?.phone)
            throw new common_1.BadRequestException('Phone required');
        return this.otp.requestOtp((0, phone_util_1.normalizeBdPhoneNumber)(body.phone));
    }
    async verifyOtp(body) {
        if (!body?.phone || !body?.code)
            throw new common_1.BadRequestException('Phone and code required');
        const token = await this.otp.verifyOtp((0, phone_util_1.normalizeBdPhoneNumber)(body.phone), body.code);
        return { success: true, searchToken: token, expiresInSeconds: 900 };
    }
    async reprint(dto) {
        return (0, order_access_1.withOrderKey)(await this.jobSearchService.reprint(dto));
    }
};
exports.JobSearchController = JobSearchController;
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 20, ttl: 60000 } }),
    (0, common_1.Get)(),
    __param(0, (0, common_1.Query)('q')),
    __param(1, (0, common_1.Query)('pin')),
    __param(2, (0, common_1.Headers)('x-search-token')),
    __param(3, (0, common_1.Headers)('x-customer-pin')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String]),
    __metadata("design:returntype", Promise)
], JobSearchController.prototype, "search", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 20, ttl: 60000 } }),
    (0, common_1.Post)(),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Headers)('x-search-token')),
    __param(2, (0, common_1.Headers)('x-customer-pin')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], JobSearchController.prototype, "searchPost", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 5, ttl: 60000 } }),
    (0, common_1.Post)('otp/request'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], JobSearchController.prototype, "requestOtp", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.Post)('otp/verify'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], JobSearchController.prototype, "verifyOtp", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 60000 } }),
    (0, common_1.UseInterceptors)(idempotency_interceptor_1.IdempotencyInterceptor),
    (0, common_1.Post)('reprint'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [reprint_unified_dto_1.ReprintUnifiedDto]),
    __metadata("design:returntype", Promise)
], JobSearchController.prototype, "reprint", null);
exports.JobSearchController = JobSearchController = __decorate([
    (0, common_1.Controller)('v1/search'),
    __metadata("design:paramtypes", [job_search_service_1.JobSearchService,
        otp_service_1.OtpService])
], JobSearchController);
//# sourceMappingURL=job-search.controller.js.map