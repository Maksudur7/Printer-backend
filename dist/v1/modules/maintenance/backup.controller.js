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
exports.BackupController = void 0;
const common_1 = require("@nestjs/common");
const backup_service_1 = require("./backup.service");
const audit_service_1 = require("../../common/audit.service");
const jwt_auth_guard_1 = require("../../shared/guards/jwt-auth.guard");
const roles_guard_1 = require("../../shared/guards/roles.guard");
const fs = __importStar(require("fs"));
let BackupController = class BackupController {
    backupService;
    audit;
    constructor(backupService, audit) {
        this.backupService = backupService;
        this.audit = audit;
    }
    record(req, action, filename) {
        return this.audit.log({
            actorId: req.user?.sub ?? null, actorEmail: req.user?.email ?? null,
            actorRole: req.user?.role ?? null, action, method: 'GET',
            path: '/v1/admin/backup', targetType: 'backup', targetId: filename ?? null,
            statusCode: 200,
        });
    }
    async getStats(req) {
        await this.record(req, 'admin.backup.list');
        return this.backupService.getBackupStats();
    }
    async triggerBackup() {
        const backupPath = await this.backupService.dumpDatabase();
        const stats = await this.backupService.getBackupStats();
        return {
            success: true,
            message: 'Database backup completed successfully',
            path: backupPath,
            latest: stats.latest,
        };
    }
    async triggerCleanup() {
        const result = await this.backupService.runFileCleanup();
        return {
            success: true,
            message: 'File retention cleanup completed',
            ...result,
        };
    }
    async restoreBackup(filename) {
        if (!filename) {
            throw new common_1.BadRequestException('Backup filename is required for restore');
        }
        return this.backupService.restoreFromBackup(filename);
    }
    async downloadBackup(filename, res, req) {
        const fullPath = this.backupService.getBackupFilePath(filename);
        await this.record(req, 'admin.backup.download', filename);
        return res.download(fullPath, filename);
    }
    async deleteBackup(filename) {
        const fullPath = this.backupService.getBackupFilePath(filename);
        fs.unlinkSync(fullPath);
        return {
            success: true,
            message: `Backup ${filename} deleted`,
        };
    }
};
exports.BackupController = BackupController;
__decorate([
    (0, common_1.Get)('stats'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], BackupController.prototype, "getStats", null);
__decorate([
    (0, common_1.Post)('run'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BackupController.prototype, "triggerBackup", null);
__decorate([
    (0, common_1.Post)('cleanup'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BackupController.prototype, "triggerCleanup", null);
__decorate([
    (0, common_1.Post)('restore'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    __param(0, (0, common_1.Body)('filename')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], BackupController.prototype, "restoreBackup", null);
__decorate([
    (0, common_1.Get)('download/:filename'),
    __param(0, (0, common_1.Param)('filename')),
    __param(1, (0, common_1.Res)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], BackupController.prototype, "downloadBackup", null);
__decorate([
    (0, common_1.Delete)(':filename'),
    __param(0, (0, common_1.Param)('filename')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], BackupController.prototype, "deleteBackup", null);
exports.BackupController = BackupController = __decorate([
    (0, common_1.Controller)('v1/admin/backup'),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    (0, roles_guard_1.Roles)('SUPER_ADMIN'),
    __metadata("design:paramtypes", [backup_service_1.BackupService,
        audit_service_1.AuditService])
], BackupController);
//# sourceMappingURL=backup.controller.js.map