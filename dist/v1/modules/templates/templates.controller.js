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
exports.TemplatesController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const throttler_1 = require("@nestjs/throttler");
const client_ip_1 = require("../../common/client-ip");
const templates_service_1 = require("./templates.service");
const template_dto_1 = require("./dto/template.dto");
const jwt_auth_guard_1 = require("../../shared/guards/jwt-auth.guard");
const templates_util_1 = require("./templates.util");
const roles_guard_1 = require("../../shared/guards/roles.guard");
let TemplatesController = class TemplatesController {
    templatesService;
    constructor(templatesService) {
        this.templatesService = templatesService;
    }
    list(req, category, subcategory, language, q, page, limit, includeInactive, active, kind) {
        const admin = this.assertAdminView(req, includeInactive, active);
        return this.templatesService.list({
            kind,
            category,
            subcategory,
            language,
            q,
            page,
            limit,
            includeInactive: admin && (0, templates_util_1.parseBooleanQuery)(includeInactive),
            active: admin ? (0, templates_util_1.parseBooleanQuery)(active) : undefined,
        });
    }
    picks(kind, language) {
        return this.templatesService.picks(String(kind ?? ''), language);
    }
    categories(req, includeInactive) {
        const admin = this.assertAdminView(req, includeInactive);
        return this.templatesService.categories(Boolean(admin && (0, templates_util_1.parseBooleanQuery)(includeInactive)));
    }
    assertAdminView(req, includeInactive, active) {
        const wantsAdminView = (0, templates_util_1.parseBooleanQuery)(includeInactive) === true ||
            (0, templates_util_1.parseBooleanQuery)(active) === false;
        if (wantsAdminView && !req?.user) {
            throw new common_1.ForbiddenException('includeInactive requires an admin login');
        }
        return Boolean(req?.user);
    }
    getById(id) {
        return this.templatesService.getById(id);
    }
    exportAll() {
        return this.templatesService.exportAll();
    }
    getBySlug(slug) {
        return this.templatesService.getBySlug(slug);
    }
    create(dto) {
        return this.templatesService.create(dto);
    }
    uploadPhoto(file) {
        return this.templatesService.uploadPhoto(file);
    }
    uploadAsset(file, body) {
        return this.templatesService.uploadAsset(file, body);
    }
    importMany(dto) {
        return this.templatesService.importMany(dto.templates);
    }
    update(id, dto) {
        return this.templatesService.update(id, dto);
    }
    remove(id) {
        return this.templatesService.remove(id);
    }
    setFeatured(id, dto) {
        return this.templatesService.setFeatured(id, dto?.featured);
    }
    duplicate(id) {
        return this.templatesService.duplicate(id);
    }
};
exports.TemplatesController = TemplatesController;
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.OptionalAdminGuard),
    (0, common_1.Header)('Cache-Control', 'public, max-age=300, stale-while-revalidate=600'),
    (0, common_1.Get)(),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('category')),
    __param(2, (0, common_1.Query)('subcategory')),
    __param(3, (0, common_1.Query)('language')),
    __param(4, (0, common_1.Query)('q')),
    __param(5, (0, common_1.Query)('page')),
    __param(6, (0, common_1.Query)('limit')),
    __param(7, (0, common_1.Query)('includeInactive')),
    __param(8, (0, common_1.Query)('active')),
    __param(9, (0, common_1.Query)('kind')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, String, String, String, String, String, String, String]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "list", null);
__decorate([
    (0, common_1.Header)('Cache-Control', 'public, max-age=300, stale-while-revalidate=600'),
    (0, common_1.Get)('picks'),
    __param(0, (0, common_1.Query)('kind')),
    __param(1, (0, common_1.Query)('language')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "picks", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.OptionalAdminGuard),
    (0, common_1.Get)('categories'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('includeInactive')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "categories", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)('admin/:id'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "getById", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)('export/all'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "exportAll", null);
__decorate([
    (0, common_1.Get)(':slug'),
    __param(0, (0, common_1.Param)('slug')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "getBySlug", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Post)(),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [template_dto_1.CreateTemplateDto]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "create", null);
__decorate([
    (0, throttler_1.Throttle)(client_ip_1.CUSTOMER_STEP),
    (0, common_1.Post)('photo'),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', { limits: { fileSize: 15 * 1024 * 1024 } })),
    __param(0, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "uploadPhoto", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Post)('upload'),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', { limits: { fileSize: 20 * 1024 * 1024 } })),
    __param(0, (0, common_1.UploadedFile)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "uploadAsset", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Post)('import'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [template_dto_1.ImportTemplatesDto]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "importMany", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Put)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, template_dto_1.UpdateTemplateDto]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "update", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Delete)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "remove", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Patch)(':id/featured'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, template_dto_1.FeaturedTemplateDto]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "setFeatured", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Post)(':id/duplicate'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], TemplatesController.prototype, "duplicate", null);
exports.TemplatesController = TemplatesController = __decorate([
    (0, common_1.Controller)('v1/templates'),
    __metadata("design:paramtypes", [templates_service_1.TemplatesService])
], TemplatesController);
//# sourceMappingURL=templates.controller.js.map