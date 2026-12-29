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
exports.KiosksController = exports.KioskController = void 0;
const common_1 = require("@nestjs/common");
const kiosk_service_1 = require("./kiosk.service");
const reports_service_1 = require("../reports/reports.service");
const create_kiosk_dto_1 = require("./dto/create-kiosk.dto");
const update_kiosk_dto_1 = require("./dto/update-kiosk.dto");
const client_1 = require("@prisma/client");
const jwt_auth_guard_1 = require("../../shared/guards/jwt-auth.guard");
const roles_guard_1 = require("../../shared/guards/roles.guard");
const kiosk_auth_guard_1 = require("../../shared/guards/kiosk-auth.guard");
let KioskController = class KioskController {
    kioskService;
    constructor(kioskService) {
        this.kioskService = kioskService;
    }
    create(createKioskDto) {
        return this.kioskService.create(createKioskDto);
    }
    getAdminStats() {
        return this.kioskService.getDashboardStats();
    }
    adminToggle(deviceId, status) {
        return this.kioskService.adminToggleStatus(deviceId, status);
    }
    remove(deviceId) {
        return this.kioskService.remove(deviceId);
    }
    update(deviceId, body) {
        return this.kioskService.updateInfo(deviceId, body);
    }
    setCommission(deviceId, body) {
        return this.kioskService.setCommissionRate(deviceId, body?.commissionRate);
    }
    rotateSecret(deviceId) {
        return this.kioskService.rotateSecret(deviceId);
    }
    findAll(req) {
        return this.kioskService.findAll(!!req.user);
    }
    findOne(deviceId, req) {
        return this.kioskService.findOne(deviceId, !!req.user || req.kiosk?.deviceId === deviceId);
    }
    heartbeat(deviceId, body) {
        return this.kioskService.updateHeartbeat(deviceId, body);
    }
    updateNetwork(deviceId, networkDto) {
        return this.kioskService.updateNetwork(deviceId, networkDto);
    }
    updateStatus(deviceId, updateDto) {
        return this.kioskService.updateStatus(deviceId, updateDto);
    }
};
exports.KioskController = KioskController;
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskRegistrationGuard),
    (0, common_1.Post)('register'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [create_kiosk_dto_1.CreateKioskDto]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "create", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)('admin/stats'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "getAdminStats", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Patch)('admin/toggle/:deviceId'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Body)('status')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "adminToggle", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Post)('admin/delete/:deviceId'),
    __param(0, (0, common_1.Param)('deviceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "remove", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Patch)('admin/update/:deviceId'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "update", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Patch)('admin/commission/:deviceId'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "setCommission", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Post)('admin/rotate-secret/:deviceId'),
    __param(0, (0, common_1.Param)('deviceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "rotateSecret", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.OptionalShopGuard),
    (0, common_1.Get)('all'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "findAll", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.OptionalShopGuard),
    (0, common_1.Get)(':deviceId'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "findOne", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskAuthGuard),
    (0, common_1.Patch)(':deviceId/heartbeat'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "heartbeat", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskAuthGuard),
    (0, common_1.Patch)(':deviceId/network'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "updateNetwork", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskAuthGuard),
    (0, common_1.Patch)(':deviceId/status'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, update_kiosk_dto_1.UpdateKioskStatusDto]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "updateStatus", null);
exports.KioskController = KioskController = __decorate([
    (0, common_1.Controller)('v1/kiosk'),
    __metadata("design:paramtypes", [kiosk_service_1.KioskService])
], KioskController);
let KiosksController = class KiosksController {
    kioskService;
    reports;
    constructor(kioskService, reports) {
        this.kioskService = kioskService;
        this.reports = reports;
    }
    shopSettings(deviceId, body, req) {
        return this.kioskService.updateShopSettings(deviceId, body, {
            isAdmin: !!req?.user,
        });
    }
    locks(deviceId, body) {
        return this.kioskService.updateLocks(deviceId, body);
    }
    printers(deviceId) {
        return this.kioskService.listPrinters(deviceId);
    }
    syncPrinters(deviceId, body) {
        return this.kioskService.syncPrintersFromAgent(deviceId, body);
    }
    updatePrinter(deviceId, printerId, body) {
        return this.kioskService.updatePrinter(deviceId, printerId, body);
    }
    activity(deviceId, limit) {
        return this.kioskService.shopActivity(deviceId, limit);
    }
    async detail(deviceId) {
        const shop = await this.kioskService.findOne(deviceId, true);
        const [printers, usage] = await Promise.all([
            this.kioskService.listPrinters(deviceId),
            this.reports
                ? this.reports.shopUsage(deviceId)
                : Promise.resolve(null),
        ]);
        const usageRow = usage?.shops?.find((s) => s.deviceId === deviceId);
        if (!shop)
            throw new common_1.NotFoundException('Kiosk not found');
        const printerRoles = {};
        for (const p of printers.printers) {
            if (p.role && p.isActive !== false) {
                printerRoles[p.role] = p.windowsName;
                printerRoles[String(p.role).toLowerCase()] = p.windowsName;
            }
        }
        return {
            shop,
            locks: shop.locks,
            shopLocked: shop.locks.shopLocked,
            lockedFeatures: shop.locks.lockedFeatures,
            featureLocks: shop.locks.featureLocks,
            priceLocked: shop.locks.priceEditLocked,
            paymentLocked: shop.locks.paymentEditLocked,
            softwareVersion: shop.softwareVersion ?? null,
            lastSeen: shop.lastHeartbeat ?? null,
            status: shop.status,
            printers: printers.printers,
            printerRoles,
            usage: usageRow ?? null,
            date: usage?.date ?? null,
            timezone: usage?.timezone ?? 'Asia/Dhaka',
        };
    }
};
exports.KiosksController = KiosksController;
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskOrAdminGuard),
    (0, common_1.Patch)(':deviceId/shop-settings'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", void 0)
], KiosksController.prototype, "shopSettings", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Patch)(':deviceId/locks'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], KiosksController.prototype, "locks", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)(':deviceId/printers'),
    __param(0, (0, common_1.Param)('deviceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], KiosksController.prototype, "printers", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskAuthGuard),
    (0, common_1.Patch)(':deviceId/printers'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], KiosksController.prototype, "syncPrinters", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Patch)(':deviceId/printers/:printerId'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Param)('printerId')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, Object]),
    __metadata("design:returntype", void 0)
], KiosksController.prototype, "updatePrinter", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)(':deviceId/activity'),
    __param(0, (0, common_1.Param)('deviceId')),
    __param(1, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], KiosksController.prototype, "activity", null);
__decorate([
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('ADMIN', 'SUPER_ADMIN'),
    (0, common_1.Get)(':deviceId/detail'),
    __param(0, (0, common_1.Param)('deviceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], KiosksController.prototype, "detail", null);
exports.KiosksController = KiosksController = __decorate([
    (0, common_1.Controller)('v1/kiosks'),
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [kiosk_service_1.KioskService,
        reports_service_1.ReportsService])
], KiosksController);
//# sourceMappingURL=kiosk.controller.js.map