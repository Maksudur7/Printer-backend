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
Object.defineProperty(exports, "__esModule", { value: true });
exports.KioskService = void 0;
exports.publicKiosk = publicKiosk;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const QRCode = __importStar(require("qrcode"));
const crypto = __importStar(require("crypto"));
function publicKiosk(kiosk) {
    if (!kiosk)
        return kiosk;
    const { apiSecret, wifiPassword, ...rest } = kiosk;
    return rest;
}
let KioskService = class KioskService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async create(createKioskDto) {
        const { name, deviceId, location } = createKioskDto;
        const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim().replace(/\/$/, '');
        const targetUrl = `${frontendUrl}/upload?deviceId=${encodeURIComponent(deviceId)}`;
        const qrCodeImage = await QRCode.toDataURL(targetUrl);
        const existing = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (existing) {
            throw new common_1.BadRequestException(`Kiosk ${deviceId} is already registered`);
        }
        const apiSecret = crypto.randomBytes(32).toString('hex');
        const kiosk = await this.prisma.kiosk.create({
            data: { name, deviceId, location, qrCodeUrl: qrCodeImage, status: 'ONLINE', apiSecret },
        });
        return { ...publicKiosk(kiosk), apiSecret };
    }
    async updateHeartbeat(deviceId) {
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (!kiosk)
            throw new common_1.NotFoundException('Kiosk not found');
        if (kiosk.status === 'MAINTENANCE' || kiosk.status === 'OFFLINE') {
            return publicKiosk(kiosk);
        }
        const updated = await this.prisma.kiosk.update({
            where: { deviceId },
            data: {
                lastHeartbeat: new Date(),
                status: 'ONLINE',
            },
        });
        return publicKiosk(updated);
    }
    async updateNetwork(deviceId, networkDto) {
        const str = (v, max) => v === undefined || v === null ? undefined : String(v).slice(0, max);
        const port = Math.floor(Number(networkDto?.localPort));
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (!kiosk)
            throw new common_1.NotFoundException('Kiosk not found');
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: {
                connectionType: ['WIFI', 'ETHERNET'].includes(String(networkDto?.connectionType || 'WIFI').toUpperCase())
                    ? String(networkDto.connectionType).toUpperCase() : 'WIFI',
                wifiSsid: str(networkDto?.wifiSsid, 64),
                wifiPassword: str(networkDto?.wifiPassword, 128),
                wifiSecurity: ['WPA', 'WEP', 'NONE'].includes(String(networkDto?.wifiSecurity || 'WPA').toUpperCase())
                    ? String(networkDto.wifiSecurity).toUpperCase() : 'WPA',
                localIp: str(networkDto?.localIp, 45),
                localPort: Number.isFinite(port) && port >= 1 && port <= 65535 ? port : 8765,
            },
        }));
    }
    async updateStatus(deviceId, updateDto) {
        const STATUSES = ['ONLINE', 'OFFLINE', 'MAINTENANCE', 'OUT_OF_PAPER', 'OUT_OF_INK', 'SYSTEM_ERROR'];
        if (updateDto.status !== undefined && !STATUSES.includes(updateDto.status)) {
            throw new common_1.BadRequestException(`Invalid kiosk status: ${updateDto.status}`);
        }
        let finalStatus = updateDto.status || 'ONLINE';
        if (updateDto.paperLevel !== undefined && updateDto.paperLevel < 5) {
            finalStatus = 'OUT_OF_PAPER';
        }
        else if (updateDto.inkLevel !== undefined && updateDto.inkLevel < 5) {
            finalStatus = 'OUT_OF_INK';
        }
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: {
                status: finalStatus,
                paperLevel: updateDto.paperLevel,
                inkLevel: updateDto.inkLevel,
                lastError: updateDto.status === 'SYSTEM_ERROR' ? 'Hardware Failure' : null
            },
        }));
    }
    async adminToggleStatus(deviceId, status) {
        const STATUSES = ['ONLINE', 'OFFLINE', 'MAINTENANCE', 'OUT_OF_PAPER', 'OUT_OF_INK', 'SYSTEM_ERROR'];
        if (!STATUSES.includes(status)) {
            throw new common_1.BadRequestException(`Invalid kiosk status: ${status}`);
        }
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: { status }
        }));
    }
    async getDashboardStats() {
        const kiosks = await this.prisma.kiosk.findMany();
        const online = kiosks.filter(k => k.status === 'ONLINE').length;
        const errors = kiosks.filter(k => ['OUT_OF_PAPER', 'OUT_OF_INK', 'SYSTEM_ERROR'].includes(k.status)).length;
        const totalRev = kiosks.reduce((acc, k) => acc + (k.totalRevenue || 0), 0);
        return {
            totalDevices: kiosks.length,
            onlineCount: online,
            errorCount: errors,
            totalRevenue: totalRev,
            devices: kiosks.map(publicKiosk)
        };
    }
    async findAll() {
        const kiosks = await this.prisma.kiosk.findMany({ orderBy: { createdAt: 'desc' } });
        return kiosks.map(publicKiosk);
    }
    async findOne(deviceId) {
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (!kiosk)
            throw new common_1.NotFoundException('Kiosk not found');
        return publicKiosk(kiosk);
    }
    async remove(deviceId) {
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (!kiosk)
            throw new common_1.NotFoundException('Kiosk not found');
        return this.prisma.$transaction(async (tx) => {
            const orders = await tx.order.findMany({
                where: { kioskId: deviceId },
                select: { id: true },
            });
            const orderIds = orders.map((o) => o.id);
            if (orderIds.length > 0) {
                await tx.payment.deleteMany({
                    where: { orderId: { in: orderIds } },
                });
            }
            await tx.order.deleteMany({ where: { kioskId: deviceId } });
            await tx.printer.deleteMany({ where: { kioskId: kiosk.id } });
            await tx.kiosk.delete({ where: { deviceId } });
            return { message: 'Kiosk and all related data deleted successfully' };
        });
    }
    async updateInfo(deviceId, data) {
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (!kiosk)
            throw new common_1.NotFoundException('Kiosk not found');
        const safe = {};
        if (typeof data?.name === 'string' && data.name.trim()) {
            safe.name = data.name.trim().slice(0, 200);
        }
        if (typeof data?.location === 'string') {
            safe.location = data.location.slice(0, 200);
        }
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: safe,
        }));
    }
    async rotateSecret(deviceId) {
        const apiSecret = crypto.randomBytes(32).toString('hex');
        const kiosk = await this.prisma.kiosk.update({ where: { deviceId }, data: { apiSecret } });
        return { ...publicKiosk(kiosk), apiSecret };
    }
};
exports.KioskService = KioskService;
exports.KioskService = KioskService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], KioskService);
;
//# sourceMappingURL=kiosk.service.js.map