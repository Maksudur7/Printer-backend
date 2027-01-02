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
var KioskService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.KioskService = void 0;
exports.publicKiosk = publicKiosk;
exports.publicShopView = publicShopView;
exports.publicPrinter = publicPrinter;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const QRCode = __importStar(require("qrcode"));
const crypto = __importStar(require("crypto"));
const money_1 = require("../../common/money");
const shop_sessions_1 = require("../../common/shop-sessions");
const phone_util_1 = require("../../common/utils/phone.util");
const shop_config_1 = require("../config/shop-config");
const printer_sync_1 = require("./printer-sync");
function publicKiosk(kiosk) {
    if (!kiosk)
        return kiosk;
    const { apiSecret, wifiPassword, ...rest } = kiosk;
    const overrides = (0, shop_config_1.parsePriceOverrides)(rest.priceOverrides);
    const locks = (0, shop_config_1.parseShopLocks)(rest);
    return {
        ...rest,
        status: (0, shop_config_1.liveStatus)(rest),
        priceOverrides: Object.keys(overrides).length ? overrides : null,
        paymentMethods: (0, shop_config_1.parsePaymentMethods)(rest.paymentMethods),
        softwareVersion: rest.softwareVersion ?? null,
        shopLocked: locks.shopLocked,
        lockedFeatures: locks.lockedFeatures,
        featureLocks: locks.featureLocks,
        priceEditLocked: locks.priceEditLocked,
        paymentEditLocked: locks.paymentEditLocked,
        locks,
    };
}
const SHOP_PUBLIC_FIELDS = ['id', 'deviceId', 'name', 'location', 'status',
    'shopLocked', 'lockedFeatures', 'featureLocks', 'paymentMethods',
    'priceOverrides'];
function publicShopView(kiosk) {
    const view = publicKiosk(kiosk);
    return Object.fromEntries(SHOP_PUBLIC_FIELDS.filter((f) => f in view).map((f) => [f, view[f]]));
}
function publicPrinter(printer) {
    if (!printer)
        return printer;
    return {
        ...printer,
        role: printer.role ? String(printer.role).toUpperCase() : null,
        isDefault: printer.isDefault === true,
        agentDefault: printer.agentDefault === true,
        status: printer.status ?? null,
        paperSizes: Array.isArray(printer.paperSizes) ? printer.paperSizes : null,
        queueCount: typeof printer.queueCount === 'number' ? printer.queueCount : null,
        capabilities: printer.capabilities ?? null,
        lastSeenAt: printer.lastSeenAt ?? null,
    };
}
let KioskService = KioskService_1 = class KioskService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async create(createKioskDto) {
        const { name, deviceId, location } = createKioskDto;
        const commissionRate = createKioskDto.commissionRate !== undefined
            ? KioskService_1.parseCommissionRate(createKioskDto.commissionRate)
            : undefined;
        const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim().replace(/\/$/, '');
        const targetUrl = `${frontendUrl}/?kiosk=${encodeURIComponent(deviceId)}`;
        const qrCodeImage = await QRCode.toDataURL(targetUrl);
        const existing = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (existing && !existing.deletedAt) {
            throw new common_1.BadRequestException(`Kiosk ${deviceId} is already registered`);
        }
        const apiSecret = crypto.randomBytes(32).toString('hex');
        const softwareVersion = (0, shop_config_1.sanitizeSoftwareVersion)(createKioskDto.softwareVersion);
        const contactPhone = createKioskDto.contactPhone?.trim()
            ? (0, phone_util_1.normalizeBdPhoneNumber)(createKioskDto.contactPhone) : undefined;
        const data = { name, deviceId, location, ...(contactPhone ? { contactPhone } : {}), qrCodeUrl: qrCodeImage, status: 'OFFLINE', apiSecret, ...(commissionRate !== undefined ? { commissionRate } : {}), ...(softwareVersion ? { softwareVersion } : {}) };
        const kiosk = existing
            ? await this.prisma.kiosk.update({ where: { deviceId },
                data: { ...data, deletedAt: null, lastHeartbeat: null, paperLevel: null, inkLevel: null } })
            : await this.prisma.kiosk.create({ data: { commissionRate: shop_config_1.NEW_SHOP_COMMISSION, ...data } });
        return { ...publicKiosk(kiosk), ...KioskService_1.pcSetup(apiSecret) };
    }
    static pcSetup(apiSecret) {
        return {
            apiSecret,
            serverUrl: (process.env.BACKEND_URL || process.env.APP_URL || '').trim().replace(/\/$/, '') || null,
            websiteUrl: (process.env.FRONTEND_URL || '').trim().replace(/\/$/, '') || null,
        };
    }
    async updateHeartbeat(deviceId, body) {
        const kiosk = await this.kioskOr404(deviceId);
        const softwareVersion = (0, shop_config_1.sanitizeSoftwareVersion)(body?.softwareVersion);
        if (Array.isArray(body?.printers)) {
            await (0, printer_sync_1.syncPrinters)(this.prisma, kiosk.id, body.printers).catch(() => null);
        }
        const firstContact = kiosk.lastHeartbeat === null;
        if (!firstContact && (kiosk.status === 'MAINTENANCE' || kiosk.status === 'OFFLINE')) {
            if (softwareVersion && softwareVersion !== kiosk.softwareVersion) {
                return publicKiosk(await this.prisma.kiosk.update({
                    where: { deviceId },
                    data: { softwareVersion },
                }));
            }
            return publicKiosk(kiosk);
        }
        const updated = await this.prisma.kiosk.update({
            where: { deviceId },
            data: {
                lastHeartbeat: new Date(),
                status: 'ONLINE',
                ...(softwareVersion ? { softwareVersion } : {}),
            },
        });
        return publicKiosk(updated);
    }
    async updateNetwork(deviceId, networkDto) {
        const str = (v, max) => v === undefined || v === null ? undefined : String(v).slice(0, max);
        const port = Math.floor(Number(networkDto?.localPort));
        await this.kioskOr404(deviceId);
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: {
                connectionType: ['WIFI', 'ETHERNET'].includes(String(networkDto?.connectionType || 'WIFI').toUpperCase())
                    ? String(networkDto.connectionType).toUpperCase() : 'WIFI',
                wifiSsid: str(networkDto?.wifiSsid, 64),
                wifiPassword: null,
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
        await this.kioskOr404(deviceId);
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: {
                lastHeartbeat: new Date(),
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
        await this.kioskOr404(deviceId);
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: { status }
        }));
    }
    async getDashboardStats() {
        const all = await this.prisma.kiosk.findMany();
        const kiosks = all.filter(k => !k.deletedAt).map(publicKiosk);
        const online = kiosks.filter(k => k.status === 'ONLINE').length;
        const errors = kiosks.filter(k => ['OUT_OF_PAPER', 'OUT_OF_INK', 'SYSTEM_ERROR'].includes(k.status)).length;
        const paid = await this.prisma.order.aggregate({
            where: { paymentStatus: 'COMPLETED' }, _sum: { paidAmount: true },
        });
        return {
            totalDevices: kiosks.length,
            onlineCount: online,
            errorCount: errors,
            totalRevenue: (0, money_1.money)(paid._sum.paidAmount ?? 0),
            devices: kiosks
        };
    }
    shopView(kiosk, full) {
        return full ? KioskService_1.stripNetwork(publicKiosk(kiosk)) : publicShopView(kiosk);
    }
    async findAll(full = false) {
        const kiosks = await this.prisma.kiosk.findMany({ orderBy: { createdAt: 'desc' } });
        return kiosks.filter((k) => !k.deletedAt).map((k) => this.shopView(k, full));
    }
    static stripNetwork(kiosk) {
        const { wifiSsid, wifiSecurity, localIp, localPort, totalRevenue, ...rest } = kiosk;
        return rest;
    }
    async findOne(deviceId, full = false) {
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (!kiosk)
            throw new common_1.NotFoundException('Kiosk not found');
        if (kiosk.deletedAt)
            throw new common_1.NotFoundException('This shop has been closed.');
        return this.shopView(kiosk, full);
    }
    async remove(deviceId) {
        await this.kioskOr404(deviceId);
        const unprintedPaidOrders = await this.prisma.order.count({
            where: {
                kioskId: deviceId,
                paymentStatus: 'COMPLETED',
                printStatus: { not: 'COMPLETED' },
            },
        });
        await this.prisma.kiosk.update({
            where: { deviceId },
            data: { deletedAt: new Date(), status: 'OFFLINE', apiSecret: null },
        });
        (0, shop_sessions_1.endShopSessions)(deviceId);
        return {
            message: 'Shop removed. Its order and payment history is kept.' +
                (unprintedPaidOrders
                    ? ` ${unprintedPaidOrders} paid order(s) were not printed yet.`
                    : ''),
            unprintedPaidOrders,
        };
    }
    static parseCommissionRate(v) {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 100) {
            throw new common_1.BadRequestException('commissionRate must be a number between 0 and 100 (percent)');
        }
        return (0, money_1.money)(n);
    }
    async setCommissionRate(deviceId, commissionRate) {
        const rate = KioskService_1.parseCommissionRate(commissionRate);
        await this.kioskOr404(deviceId);
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: { commissionRate: rate },
        }));
    }
    async updateShopSettings(deviceId, body, actor = { isAdmin: false }) {
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new common_1.BadRequestException('Shop settings body must be an object');
        }
        const data = {};
        if (body.priceOverrides !== undefined) {
            data.priceOverrides = (0, shop_config_1.validatePriceOverrides)(body.priceOverrides);
        }
        if (body.paymentMethods !== undefined) {
            data.paymentMethods = (0, shop_config_1.validatePaymentMethods)(body.paymentMethods);
        }
        if (!Object.keys(data).length) {
            throw new common_1.BadRequestException('Nothing to update: send priceOverrides and/or paymentMethods');
        }
        const kiosk = await this.kioskOr404(deviceId);
        if (!actor.isAdmin) {
            const locks = (0, shop_config_1.parseShopLocks)(kiosk);
            if (data.priceOverrides !== undefined && locks.priceEditLocked) {
                throw new common_1.ForbiddenException({
                    code: 'PRICE_EDIT_LOCKED',
                    message: 'Price editing is locked for this shop by the admin.',
                });
            }
            if (data.paymentMethods !== undefined && locks.paymentEditLocked) {
                throw new common_1.ForbiddenException({
                    code: 'PAYMENT_EDIT_LOCKED',
                    message: 'Payment-method editing is locked for this shop by the admin.',
                });
            }
        }
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: data,
        }));
    }
    async updateLocks(deviceId, body) {
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new common_1.BadRequestException('Locks body must be an object');
        }
        const data = {};
        const bool = (key) => {
            if (body[key] === undefined)
                return;
            if (typeof body[key] !== 'boolean') {
                throw new common_1.BadRequestException(`${key} must be true or false`);
            }
            data[key] = body[key];
        };
        bool('shopLocked');
        bool('priceEditLocked');
        bool('paymentEditLocked');
        const lockedFeatures = (0, shop_config_1.lockedFeaturesFromBody)(body);
        if (lockedFeatures !== undefined) {
            data.lockedFeatures = lockedFeatures;
        }
        if (!Object.keys(data).length) {
            throw new common_1.BadRequestException('Nothing to update: send shopLocked, featureLocks, priceEditLocked and/or paymentEditLocked');
        }
        await this.kioskOr404(deviceId);
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: data,
        }));
    }
    async kioskOr404(deviceId) {
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (!kiosk)
            throw new common_1.NotFoundException('Kiosk not found');
        if (kiosk.deletedAt) {
            throw new common_1.NotFoundException('This shop has been removed. Register the same machine number again to bring it back.');
        }
        return kiosk;
    }
    async syncPrintersFromAgent(deviceId, body) {
        if (!body || typeof body !== 'object' || !Array.isArray(body.printers)) {
            throw new common_1.BadRequestException('Body must be { printers: [...], softwareVersion? }');
        }
        const kiosk = await this.kioskOr404(deviceId);
        const synced = await (0, printer_sync_1.syncPrinters)(this.prisma, kiosk.id, body.printers);
        const softwareVersion = (0, shop_config_1.sanitizeSoftwareVersion)(body.softwareVersion);
        await this.prisma.kiosk.update({
            where: { deviceId },
            data: {
                lastHeartbeat: new Date(),
                ...(kiosk.lastHeartbeat === null ? { status: 'ONLINE' } : {}),
                ...(softwareVersion ? { softwareVersion } : {}),
            },
        });
        const { printers } = await this.listPrinters(deviceId);
        return {
            deviceId,
            synced,
            softwareVersion: softwareVersion ?? kiosk.softwareVersion ?? null,
            printerRoles: (0, printer_sync_1.printerRolesMap)(printers),
            printers,
        };
    }
    async listPrinters(deviceId) {
        const kiosk = await this.kioskOr404(deviceId);
        const printers = await this.prisma.printer.findMany({
            where: { kioskId: kiosk.id },
            orderBy: [{ isDefault: 'desc' }, { windowsName: 'asc' }],
        });
        return {
            deviceId,
            kioskName: kiosk.name ?? null,
            printers: printers.map(publicPrinter),
        };
    }
    async updatePrinter(deviceId, printerId, body) {
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new common_1.BadRequestException('Printer update body must be an object');
        }
        const data = {};
        if (body.isDefault !== undefined) {
            if (typeof body.isDefault !== 'boolean') {
                throw new common_1.BadRequestException('isDefault must be true or false');
            }
            data.isDefault = body.isDefault;
        }
        if (body.isActive !== undefined) {
            if (typeof body.isActive !== 'boolean') {
                throw new common_1.BadRequestException('isActive must be true or false');
            }
            data.isActive = body.isActive;
        }
        if (body.role !== undefined)
            data.role = (0, shop_config_1.validatePrinterRole)(body.role);
        if (body.displayName !== undefined) {
            if (typeof body.displayName !== 'string' || !body.displayName.trim()) {
                throw new common_1.BadRequestException('displayName must be a non-empty string');
            }
            data.displayName = body.displayName.trim().slice(0, 200);
        }
        if (!Object.keys(data).length) {
            throw new common_1.BadRequestException('Nothing to update: send isDefault, role, displayName and/or isActive');
        }
        const kiosk = await this.kioskOr404(deviceId);
        const db = this.prisma;
        const printer = (await db.printer.findFirst({
            where: { id: printerId, kioskId: kiosk.id },
        }).catch(() => null)) ||
            (await db.printer.findFirst({
                where: { windowsName: printerId, kioskId: kiosk.id },
            }));
        if (!printer)
            throw new common_1.NotFoundException('Printer not found for this kiosk');
        if (data.isDefault === true) {
            await db.printer.updateMany({
                where: { kioskId: kiosk.id, id: { not: printer.id } },
                data: { isDefault: false },
            });
        }
        if (typeof data.role === 'string') {
            await db.printer.updateMany({
                where: { kioskId: kiosk.id, id: { not: printer.id }, role: data.role },
                data: { role: null },
            });
        }
        const updated = await db.printer.update({
            where: { id: printer.id },
            data,
        });
        return publicPrinter(updated);
    }
    async shopActivity(deviceId, limitRaw) {
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
        if (!kiosk)
            throw new common_1.NotFoundException('Kiosk not found');
        const limit = Math.min(100, Math.max(1, Math.floor(Number(limitRaw)) || 50));
        const orders = await this.prisma.order.findMany({
            where: { kioskId: deviceId },
            orderBy: { createdAt: 'desc' },
            take: limit,
            include: {
                photoJob: { select: { token: true, status: true } },
                designJob: { select: { token: true, status: true } },
                documentJob: { select: { token: true, status: true, docType: true } },
                templateJob: { select: { token: true, status: true } },
                reprintLog: { select: { token: true, serviceType: true } },
                customer: { select: { name: true, phone: true } },
            },
        });
        return {
            deviceId,
            kioskName: kiosk.name ?? null,
            count: orders.length,
            activity: orders.map((o) => {
                const job = o.photoJob || o.designJob || o.documentJob || o.templateJob;
                return {
                    orderId: o.id,
                    orderNumber: o.orderNumber,
                    token: job?.token ?? o.reprintLog?.token ?? null,
                    serviceType: o.serviceType,
                    docType: o.documentJob?.docType ?? null,
                    jobStatus: job?.status ?? null,
                    paymentStatus: o.paymentStatus,
                    printStatus: o.printStatus,
                    totalAmount: o.totalAmount ?? null,
                    paidAmount: o.paidAmount ?? 0,
                    copyCount: o.copyCount,
                    paperSize: o.paperSize,
                    isColor: o.isColor,
                    customerName: o.customer?.name ?? null,
                    phoneLast4: o.customer?.phone
                        ? String(o.customer.phone).slice(-4)
                        : o.userPhone
                            ? String(o.userPhone).slice(-4)
                            : null,
                    createdAt: o.createdAt,
                    updatedAt: o.updatedAt,
                };
            }),
        };
    }
    async updateInfo(deviceId, data) {
        await this.kioskOr404(deviceId);
        const safe = {};
        if (data?.commissionRate !== undefined) {
            safe.commissionRate =
                KioskService_1.parseCommissionRate(data.commissionRate);
        }
        if (typeof data?.name === 'string' && data.name.trim()) {
            safe.name = data.name.trim().slice(0, 200);
        }
        if (typeof data?.location === 'string') {
            safe.location = data.location.slice(0, 200);
        }
        if (typeof data?.contactPhone === 'string') {
            safe.contactPhone = data.contactPhone.trim() ? (0, phone_util_1.normalizeBdPhoneNumber)(data.contactPhone) : null;
        }
        return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: safe,
        }));
    }
    async rotateSecret(deviceId) {
        await this.kioskOr404(deviceId);
        const apiSecret = crypto.randomBytes(32).toString('hex');
        const kiosk = await this.prisma.kiosk.update({ where: { deviceId }, data: { apiSecret } });
        (0, shop_sessions_1.endShopSessions)(deviceId);
        return { ...publicKiosk(kiosk), ...KioskService_1.pcSetup(apiSecret) };
    }
};
exports.KioskService = KioskService;
exports.KioskService = KioskService = KioskService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], KioskService);
;
//# sourceMappingURL=kiosk.service.js.map