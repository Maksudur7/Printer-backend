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
exports.ShopLeadsModule = exports.ShopLeadsController = exports.ShopLeadsService = exports.LEAD_STATUSES = void 0;
const common_1 = require("@nestjs/common");
const throttler_1 = require("@nestjs/throttler");
const phone_util_1 = require("../../common/utils/phone.util");
const jwt_auth_guard_1 = require("../../shared/guards/jwt-auth.guard");
const roles_guard_1 = require("../../shared/guards/roles.guard");
const prisma_module_1 = require("../../shared/prisma/prisma.module");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
exports.LEAD_STATUSES = ['NEW', 'CONTACTED', 'JOINED', 'CLOSED'];
let ShopLeadsService = class ShopLeadsService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async create(body) {
        const text = (key, max, missing) => {
            const value = String(body?.[key] ?? '').trim().slice(0, max);
            if (missing && value.length < 2)
                throw new common_1.BadRequestException(missing);
            return value;
        };
        const lead = {
            shopName: text('shopName', 120, 'দোকানের নাম লিখুন'),
            ownerName: text('ownerName', 120, 'আপনার নাম লিখুন'),
            area: text('area', 200, 'দোকানের এলাকা লিখুন'),
            phone: (0, phone_util_1.normalizeBdPhoneNumber)(String(body?.phone ?? '')),
            note: text('note', 500) || null,
        };
        await this.prisma.shopLead.upsert({
            where: { phone: lead.phone }, create: lead, update: {},
        });
        return { success: true };
    }
    list() {
        return this.prisma.shopLead.findMany({ orderBy: { createdAt: 'desc' }, take: 300 });
    }
    async setStatus(id, status) {
        if (!exports.LEAD_STATUSES.includes(String(status))) {
            throw new common_1.BadRequestException('Unknown status');
        }
        const lead = await this.prisma.shopLead.findUnique({ where: { id } });
        if (!lead)
            throw new common_1.NotFoundException('আবেদনটি পাওয়া যায়নি');
        return this.prisma.shopLead.update({ where: { id }, data: { status: String(status) } });
    }
};
exports.ShopLeadsService = ShopLeadsService;
exports.ShopLeadsService = ShopLeadsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ShopLeadsService);
let ShopLeadsController = class ShopLeadsController {
    leads;
    constructor(leads) {
        this.leads = leads;
    }
    create(body) {
        return this.leads.create(body);
    }
    list() {
        return this.leads.list();
    }
    setStatus(id, body) {
        return this.leads.setStatus(id, body?.status);
    }
};
exports.ShopLeadsController = ShopLeadsController;
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 5, ttl: 60_000 } }),
    (0, common_1.Post)(),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], ShopLeadsController.prototype, "create", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], ShopLeadsController.prototype, "list", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Patch)(':id'),
    __param(0, (0, common_1.Param)('id', common_1.ParseUUIDPipe)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], ShopLeadsController.prototype, "setStatus", null);
exports.ShopLeadsController = ShopLeadsController = __decorate([
    (0, common_1.Controller)('v1/shop-leads'),
    __metadata("design:paramtypes", [ShopLeadsService])
], ShopLeadsController);
let ShopLeadsModule = class ShopLeadsModule {
};
exports.ShopLeadsModule = ShopLeadsModule;
exports.ShopLeadsModule = ShopLeadsModule = __decorate([
    (0, common_1.Module)({
        imports: [prisma_module_1.PrismaModule],
        controllers: [ShopLeadsController],
        providers: [ShopLeadsService],
    })
], ShopLeadsModule);
//# sourceMappingURL=shop-leads.module.js.map