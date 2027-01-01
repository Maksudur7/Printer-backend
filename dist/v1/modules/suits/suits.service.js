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
exports.SuitsService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const storage_service_1 = require("../../shared/storage/storage.service");
const suit_image_1 = require("./suit-image");
let SuitsService = class SuitsService {
    prisma;
    storage;
    constructor(prisma, storage) {
        this.prisma = prisma;
        this.storage = storage;
    }
    list(includeInactive = false) {
        return this.prisma.suitAsset.findMany({
            where: includeInactive ? {} : { active: true },
            select: { id: true, name: true, active: true },
            orderBy: { createdAt: 'asc' },
        });
    }
    async find(id) {
        const suit = await this.prisma.suitAsset.findUnique({ where: { id } });
        if (!suit)
            throw new common_1.NotFoundException('পোশাকটি পাওয়া যায়নি');
        return suit;
    }
    async image(id) {
        const suit = await this.find(id);
        return {
            data: await this.storage.readFile(suit.imagePath),
            neck: suit.neck.map((p) => p.join(',')).join(' '),
        };
    }
    async create(file, body) {
        if (!file?.buffer)
            throw new common_1.BadRequestException('পোশাকের ছবি দিন');
        const name = String(body.name ?? '').trim().slice(0, 60);
        if (name.length < 2)
            throw new common_1.BadRequestException('পোশাকের নাম দিন');
        const neck = (0, suit_image_1.parseNeck)(body.neck, (0, suit_image_1.transparentPngSize)(file.buffer));
        const id = (0, node_crypto_1.randomUUID)();
        const imagePath = await this.storage.saveFile(`suits/${id}.png`, file.buffer, 'image/png');
        return this.prisma.suitAsset.create({
            data: { id, name, imagePath, neck },
            select: { id: true, name: true, active: true },
        });
    }
    async setActive(id, active) {
        await this.find(id);
        return this.prisma.suitAsset.update({
            where: { id },
            data: { active },
            select: { id: true, name: true, active: true },
        });
    }
    async remove(id) {
        await this.find(id);
        await this.prisma.suitAsset.delete({ where: { id } });
        return { success: true };
    }
};
exports.SuitsService = SuitsService;
exports.SuitsService = SuitsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService])
], SuitsService);
//# sourceMappingURL=suits.service.js.map