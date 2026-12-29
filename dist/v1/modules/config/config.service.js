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
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfigService = exports.SHOP_LOOKUP_TIMEOUT_MS = void 0;
const common_1 = require("@nestjs/common");
const pricing_1 = require("./pricing");
const gateways_1 = require("../payments/gateways");
const shop_config_1 = require("./shop-config");
const app_config_1 = require("./app-config");
const retention_1 = require("../../common/retention");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const money_1 = require("../../common/money");
exports.SHOP_LOOKUP_TIMEOUT_MS = 10_000;
let ConfigService = class ConfigService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    present(row) {
        const resolved = (0, app_config_1.resolveAppConfig)(row);
        return {
            ...row,
            designPrices: resolved.designPrices,
            documentPrices: resolved.documentPrices,
            services: resolved.services,
            banner: resolved.banner,
        };
    }
    async get() {
        let config = await this.prisma.config.findFirst({ orderBy: { id: 'asc' } });
        if (!config) {
            config = await this.prisma.config.create({
                data: (0, app_config_1.seedConfigData)(),
            });
        }
        return this.present(config);
    }
    async pricing(kioskDeviceId) {
        const wanted = String(kioskDeviceId ?? '').trim();
        const timeout = (ms = 2500, value = null) => new Promise((resolve) => {
            const timer = setTimeout(() => resolve(value), ms);
            timer.unref?.();
        });
        const SLOW = Symbol('slow');
        const [config, shop] = await Promise.all([
            Promise.race([
                this.prisma.config.findFirst({ orderBy: { id: 'asc' } }).catch(() => null),
                timeout(),
            ]),
            wanted
                ? Promise.race([
                    (0, shop_config_1.loadShopSettings)(this.prisma, wanted),
                    timeout(exports.SHOP_LOOKUP_TIMEOUT_MS, SLOW),
                ])
                : Promise.resolve(null),
        ]);
        if (shop === SLOW) {
            throw new common_1.ServiceUnavailableException({
                code: 'CONFIG_UNAVAILABLE',
                message: 'Shop prices are loading slowly, please retry',
            });
        }
        if (wanted && !shop) {
            throw new common_1.NotFoundException({
                code: 'KIOSK_NOT_FOUND',
                message: `Kiosk "${wanted}" not found`,
            });
        }
        return {
            ...(0, pricing_1.buildPricingTable)(config, shop?.priceOverrides),
            paymentMethods: shop
                ? shop.paymentMethods
                : [...shop_config_1.DEFAULT_PAYMENT_METHODS],
            availablePaymentMethods: (0, gateways_1.availableShopMethods)(shop ? shop.paymentMethods : shop_config_1.DEFAULT_PAYMENT_METHODS),
            priceOverrides: shop ? shop.priceOverrides : null,
            locks: shop ? shop.locks : null,
            shopLocked: shop ? shop.locks.shopLocked : false,
            lockedFeatures: shop ? shop.locks.lockedFeatures : [],
            priceLocked: shop ? shop.locks.priceEditLocked : false,
            paymentLocked: shop ? shop.locks.paymentEditLocked : false,
            printerRoles: shop ? shop.printerRoles : {},
            kiosk: shop ? { deviceId: shop.deviceId, name: shop.name } : null,
            shop: shop
                ? {
                    deviceId: shop.deviceId,
                    name: shop.name,
                    locked: shop.locks.shopLocked,
                    lockedFeatures: shop.locks.lockedFeatures,
                    featureLocks: shop.locks.featureLocks,
                    online: shop.online,
                    priceLocked: shop.locks.priceEditLocked,
                    paymentLocked: shop.locks.paymentEditLocked,
                    paymentMethods: shop.paymentMethods,
                    printerRoles: shop.printerRoles,
                    printOptions: shop.printOptions,
                }
                : null,
        };
    }
    async banner() {
        const config = await this.prisma.config.findFirst({ orderBy: { id: 'asc' } }).catch(() => null);
        return (0, app_config_1.resolveAppConfig)(config).banner;
    }
    retention() {
        return (0, retention_1.retentionPolicy)();
    }
    async update(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new common_1.BadRequestException('Config update body must be an object');
        }
        const out = {};
        const price = (v, label) => {
            if (v === undefined)
                return undefined;
            const n = Number(v);
            if (!Number.isFinite(n) || n <= 0 || n > 100000) {
                throw new common_1.BadRequestException(`${label} must be a number greater than 0 and at most 100000`);
            }
            return (0, money_1.money)(n);
        };
        const bool = (v, label) => {
            if (v === undefined)
                return undefined;
            if (typeof v !== 'boolean') {
                throw new common_1.BadRequestException(`${label} must be true or false`);
            }
            return v;
        };
        const text = (v, label, max) => {
            if (v === undefined)
                return undefined;
            if (typeof v !== 'string' || v.length > max) {
                throw new common_1.BadRequestException(`${label} must be a string of at most ${max} characters`);
            }
            return v.trim();
        };
        const set = (key, v) => {
            if (v !== undefined)
                out[key] = v;
        };
        set('bwPrice', price(data.bwPrice, 'bwPrice'));
        set('colorPrice', price(data.colorPrice, 'colorPrice'));
        set('photo4RPrice', price(data.photo4RPrice, 'photo4RPrice'));
        set('visitingCard100', price(data.visitingCard100, 'visitingCard100'));
        if (data.paperThreshold !== undefined) {
            const threshold = Number(data.paperThreshold);
            if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
                throw new common_1.BadRequestException('paperThreshold must be between 0 and 100');
            }
            out.paperThreshold = Math.floor(threshold);
        }
        for (const [svc, column] of Object.entries(app_config_1.DESIGN_PRICE_COLUMNS)) {
            set(column, price(data.designPrices?.[svc], `designPrices.${svc}`));
            set(column, price(data[column], column));
        }
        for (const [doc, column] of Object.entries(app_config_1.DOCUMENT_PRICE_COLUMNS)) {
            set(column, price(data.documentPrices?.[doc], `documentPrices.${doc}`));
            set(column, price(data[column], column));
        }
        if (out.priceDesignVisitingCard !== undefined && data.visitingCard100 === undefined) {
            out.visitingCard100 = (0, money_1.mulQty)(out.priceDesignVisitingCard, 100);
        }
        else if (out.visitingCard100 !== undefined &&
            out.priceDesignVisitingCard === undefined) {
            out.priceDesignVisitingCard =
                (0, money_1.fromPaisa)(Math.round((0, money_1.toPaisa)(out.visitingCard100) / 100));
        }
        for (const name of app_config_1.SERVICE_NAMES) {
            const column = app_config_1.SERVICE_COLUMNS[name];
            set(column, bool(data.services?.[name], `services.${name}`));
            set(column, bool(data[column], column));
        }
        set('bannerTitle', text(data.banner?.title, 'banner.title', 120));
        set('bannerText', text(data.banner?.text, 'banner.text', 500));
        set('bannerActive', bool(data.banner?.active, 'banner.active'));
        set('bannerTitle', text(data.bannerTitle, 'bannerTitle', 120));
        set('bannerText', text(data.bannerText, 'bannerText', 500));
        set('bannerActive', bool(data.bannerActive, 'bannerActive'));
        if (!Object.keys(out).length) {
            throw new common_1.BadRequestException('No recognised config fields to update');
        }
        const config = await this.get();
        const updated = await this.prisma.config.update({
            where: { id: config.id },
            data: out,
        });
        return this.present(updated);
    }
};
exports.ConfigService = ConfigService;
exports.ConfigService = ConfigService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ConfigService);
//# sourceMappingURL=config.service.js.map