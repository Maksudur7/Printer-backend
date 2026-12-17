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
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.KioskController = void 0;
const common_1 = require("@nestjs/common");
const kiosk_service_1 = require("./kiosk.service");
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
    rotateSecret(deviceId) {
        return this.kioskService.rotateSecret(deviceId);
    }
    findAll() {
        return this.kioskService.findAll();
    }
    findOne(deviceId) {
        return this.kioskService.findOne(deviceId);
    }
    heartbeat(deviceId) {
        return this.kioskService.updateHeartbeat(deviceId);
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
    __metadata("design:paramtypes", [String, typeof (_a = typeof client_1.KioskStatus !== "undefined" && client_1.KioskStatus) === "function" ? _a : Object]),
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
    (0, common_1.Post)('admin/rotate-secret/:deviceId'),
    __param(0, (0, common_1.Param)('deviceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "rotateSecret", null);
__decorate([
    (0, common_1.Get)('all'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "findAll", null);
__decorate([
    (0, common_1.Get)(':deviceId'),
    __param(0, (0, common_1.Param)('deviceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], KioskController.prototype, "findOne", null);
__decorate([
    (0, common_1.UseGuards)(kiosk_auth_guard_1.KioskAuthGuard),
    (0, common_1.Patch)(':deviceId/heartbeat'),
    __param(0, (0, common_1.Param)('deviceId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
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
//# sourceMappingURL=kiosk.controller.js.map