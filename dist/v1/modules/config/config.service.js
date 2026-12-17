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
exports.ConfigService = void 0;
const common_1 = require("@nestjs/common");
const pricing_1 = require("./pricing");
const retention_1 = require("../../common/retention");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
let ConfigService = class ConfigService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async get() {
        try {
            let config = await this.prisma.config.findFirst();
            if (!config) {
                config = await this.prisma.config.create({
                    data: { bwPrice: 2, colorPrice: 5, paperThreshold: 5 }
                });
            }
            return config;
        }
        catch (error) {
            console.error('Prisma Config Error:', error);
            throw new Error(`Prisma Error: ${error.message}`);
        }
    }
    async pricing() {
        const config = await Promise.race([
            this.prisma.config.findFirst().catch(() => null),
            new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
        ]);
        return (0, pricing_1.buildPricingTable)(config);
    }
    retention() {
        return (0, retention_1.retentionPolicy)();
    }
    async update(data) {
        const price = (v, label) => {
            if (v === undefined)
                return undefined;
            const n = parseFloat(v);
            if (!Number.isFinite(n) || n <= 0 || n > 100000) {
                throw new common_1.BadRequestException(`${label} must be a number greater than 0 and at most 100000`);
            }
            return n;
        };
        const threshold = data.paperThreshold !== undefined
            ? parseInt(data.paperThreshold) : undefined;
        if (threshold !== undefined &&
            (!Number.isFinite(threshold) || threshold < 0 || threshold > 100)) {
            throw new common_1.BadRequestException('paperThreshold must be between 0 and 100');
        }
        const config = await this.get();
        return this.prisma.config.update({
            where: { id: config.id },
            data: {
                bwPrice: price(data.bwPrice, 'bwPrice'),
                colorPrice: price(data.colorPrice, 'colorPrice'),
                photo4RPrice: price(data.photo4RPrice, 'photo4RPrice'),
                visitingCard100: price(data.visitingCard100, 'visitingCard100'),
                paperThreshold: threshold,
            }
        });
    }
};
exports.ConfigService = ConfigService;
exports.ConfigService = ConfigService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ConfigService);
//# sourceMappingURL=config.service.js.map