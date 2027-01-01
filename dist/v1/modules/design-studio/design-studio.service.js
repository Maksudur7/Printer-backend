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
var DesignStudioService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DesignStudioService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const print_gateway_1 = require("../print-gateway/print.gateway");
const customer_service_1 = require("../customer/customer.service");
const token_util_1 = require("../../common/utils/token.util");
const path_util_1 = require("../../common/utils/path.util");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const storage_service_1 = require("../../shared/storage/storage.service");
const design_pricing_1 = require("./design-pricing");
const app_config_1 = require("../config/app-config");
const retention_1 = require("../../common/retention");
let DesignStudioService = DesignStudioService_1 = class DesignStudioService {
    prisma;
    printGateway;
    customerService;
    storage;
    logger = new common_1.Logger(DesignStudioService_1.name);
    constructor(prisma, printGateway, customerService, storage) {
        this.prisma = prisma;
        this.printGateway = printGateway;
        this.customerService = customerService;
        this.storage = storage;
    }
    async resolveKiosk(kioskIdInput) {
        const rawId = (kioskIdInput || '').trim();
        let kiosk = await this.prisma.kiosk.findUnique({
            where: { deviceId: rawId },
        });
        if (!kiosk) {
            kiosk = await this.prisma.kiosk.findUnique({
                where: { id: rawId },
            });
        }
        if (!kiosk) {
            throw new common_1.BadRequestException(`সিস্টেমে কিওস্ক (${rawId}) নিবন্ধিত পাওয়া যায়নি`);
        }
        return kiosk;
    }
    sanitize(job) {
        if (!job)
            return job;
        const { customer, order, designData, docData, ...rest } = job;
        for (const k of Object.keys(rest))
            if (/Path$/.test(k))
                delete rest[k];
        return { ...rest,
            customer: customer ? { id: customer.id } : null,
            order: order ? { id: order.id, orderNumber: order.orderNumber,
                paymentStatus: order.paymentStatus, printStatus: order.printStatus,
                totalAmount: order.totalAmount } : null };
    }
    assertDataSize(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new common_1.BadRequestException('সঠিক ডাটা দিন');
        }
        if (JSON.stringify(data).length > 65536) {
            throw new common_1.BadRequestException('ডাটা অতিরিক্ত বড় (সর্বোচ্চ 64KB)');
        }
    }
    fileAvailable(rel) {
        try {
            if (this.storage)
                return this.storage.fileExists(rel);
            return fs.existsSync((0, path_util_1.toStorageAbsolutePath)(rel));
        }
        catch {
            return false;
        }
    }
    async createDesignJob(dto) {
        const appConfig = await (0, app_config_1.assertServiceEnabled)(this.prisma, 'design', dto.kioskId);
        this.assertDataSize(dto.designData);
        const d = dto.designData;
        if (!String(d.companyName || d.instituteName || d.shopName || '').trim() &&
            !String(d.ownerName || d.studentName || d.employeeName || d.proprietor || '').trim()) {
            throw new common_1.BadRequestException('প্রতিষ্ঠান/দোকান বা মালিকের নাম আবশ্যক');
        }
        const minQty = (0, design_pricing_1.designMinQuantity)(dto.serviceType);
        if ((Number(dto.copyCount) || minQty) < minQty) {
            throw new common_1.BadRequestException(`সর্বনিম্ন অর্ডার ${minQty} কপি`);
        }
        const paperSize = (0, design_pricing_1.normalizeDesignPaper)(dto.serviceType, dto.paperSize);
        const kiosk = await this.resolveKiosk(dto.kioskId);
        let customer = null;
        if (dto.phone) {
            try {
                customer = await this.customerService.findOrCreate(dto.phone, dto.name);
                await this.prisma.customer.update({
                    where: { id: customer.id },
                    data: { totalJobs: { increment: 1 } },
                });
            }
            catch (err) {
                this.logger.warn(`Customer lookup/upsert failed: ${err.message}`);
            }
        }
        const token = await (0, token_util_1.generateUniqueToken)('DS', async (t) => {
            const exists = await this.prisma.designJob.findUnique({
                where: { token: t },
            });
            return !!exists;
        });
        const priced = (0, design_pricing_1.designTotal)(dto.serviceType, Number(dto.copyCount) || minQty, paperSize, dto.isDoubleSide, appConfig.designPrices[String(dto.serviceType).toUpperCase()]);
        const copyCount = priced.copyCount;
        const unitPrice = priced.unitPrice;
        const totalAmount = priced.totalAmount;
        const order = await this.prisma.order.create({
            data: {
                kioskId: kiosk.deviceId,
                customerId: customer?.id ?? null,
                serviceType: 'DESIGN_STUDIO',
                fileName: `${dto.templateName}-${token}`,
                copyCount,
                isColor: true,
                paperSize,
                totalAmount,
                paymentStatus: 'PENDING',
                printStatus: 'WAITING_FOR_PAYMENT',
            },
        });
        const designJob = await this.prisma.designJob.create({
            data: {
                token,
                orderId: order.id,
                customerId: customer?.id ?? null,
                kioskId: kiosk.deviceId,
                templateId: dto.templateId,
                templateName: dto.templateName,
                serviceType: dto.serviceType,
                designData: dto.designData,
                paperSize,
                isDoubleSide: !!dto.isDoubleSide,
                copyCount,
                unitPrice,
                totalAmount,
                status: 'RENDERING',
            },
        });
        const renderQueued = this.printGateway.emitToKiosk(kiosk.deviceId, 'render_design_job', {
            jobId: designJob.id,
            token: designJob.token,
            orderId: order.id,
            templateId: designJob.templateId,
            templateName: designJob.templateName,
            serviceType: designJob.serviceType,
            designData: designJob.designData,
            paperSize: designJob.paperSize,
            isDoubleSide: designJob.isDoubleSide,
            copyCount: designJob.copyCount,
        });
        return {
            success: true,
            jobId: designJob.id,
            token: designJob.token,
            orderId: order.id,
            customer: customer ? { id: customer.id } : null,
            totalAmount,
            renderQueued,
            job: this.sanitize(designJob),
        };
    }
    async triggerRender(jobId) {
        const job = await this.findById(jobId);
        if ((0, retention_1.detailsErased)(job.designData, job.createdAt, 'designs')) {
            throw new common_1.BadRequestException(retention_1.DETAILS_ERASED_MESSAGE);
        }
        const kiosk = await this.resolveKiosk(job.kioskId);
        await this.prisma.designJob.update({
            where: { id: jobId },
            data: { status: 'RENDERING' },
        });
        const renderQueued = this.printGateway.emitToKiosk(kiosk.deviceId, 'render_design_job', {
            jobId: job.id,
            token: job.token,
            orderId: job.orderId,
            templateId: job.templateId,
            templateName: job.templateName,
            serviceType: job.serviceType,
            designData: job.designData,
            paperSize: job.paperSize,
            isDoubleSide: job.isDoubleSide,
            copyCount: job.copyCount,
        });
        return {
            success: true,
            message: 'ডিজাইন রেন্ডারিং শুরু হয়েছে',
            jobId: job.id,
            status: 'RENDERING',
            renderQueued,
        };
    }
    async findByToken(token) {
        return this.sanitize(await this.findByTokenRaw(token));
    }
    async findByTokenRaw(token) {
        const job = await this.prisma.designJob.findUnique({
            where: { token: (0, token_util_1.normalizeServiceToken)(token) },
            include: {
                customer: {
                    select: { id: true, phone: true, name: true, totalJobs: true },
                },
                order: {
                    select: { id: true, orderNumber: true, paymentStatus: true, printStatus: true },
                },
            },
        });
        if (!job) {
            throw new common_1.NotFoundException(`Token ${token} পাওয়া যায়নি`);
        }
        return job;
    }
    async findByIdPublic(jobId) {
        return this.sanitize(await this.findById(jobId));
    }
    async findById(jobId) {
        const job = await this.prisma.designJob.findUnique({
            where: { id: jobId },
            include: {
                customer: true,
                order: true,
            },
        });
        if (!job) {
            throw new common_1.NotFoundException(`Design Job ${jobId} পাওয়া যায়নি`);
        }
        return job;
    }
    async reprint(token, dto) {
        const job = await this.findByTokenRaw(token);
        if (!['READY', 'PRINTING', 'COMPLETED'].includes(job.status)) {
            throw new common_1.BadRequestException(`Job is ${job.status}; it cannot be reprinted`);
        }
        const kiosk = await this.resolveKiosk(dto.kioskId || job.kioskId);
        await (0, app_config_1.assertShopOrderAllowed)(this.prisma, kiosk.deviceId, 'reprint');
        const relativePrintPath = job.printFilePath;
        if (!relativePrintPath) {
            throw new common_1.BadRequestException('ডিজাইনটি এখনও রেন্ডার সম্পন্ন হয়নি বা প্রিন্ট ফাইল অনুপস্থিত');
        }
        if (!this.fileAvailable(relativePrintPath)) {
            throw new common_1.BadRequestException('প্রিন্ট PDF সার্ভারে খুঁজে পাওয়া যায়নি। পুনরায় রেন্ডার করতে হবে।');
        }
        const minQty = Math.min((0, design_pricing_1.designMinQuantity)(job.serviceType), job.copyCount || Infinity);
        if ((Number(dto.copyCount) || minQty) < minQty) {
            throw new common_1.BadRequestException(`সর্বনিম্ন অর্ডার ${minQty} কপি`);
        }
        const appConfig = await (0, app_config_1.loadAppConfigStrict)(this.prisma, kiosk.deviceId);
        const priced = (0, design_pricing_1.designTotal)(job.serviceType, Number(dto.copyCount) || job.copyCount || 100, job.paperSize, job.isDoubleSide, appConfig.designPrices[String(job.serviceType).toUpperCase()]);
        const copyCount = priced.copyCount;
        const reprintAmount = priced.totalAmount;
        const updatedJob = await this.prisma.designJob.update({
            where: { token: job.token },
            data: {
                reprintCount: { increment: 1 },
                lastReprintAt: new Date(),
            },
        });
        const reprintOrder = await this.prisma.order.create({
            data: {
                kioskId: kiosk.deviceId,
                customerId: job.customerId,
                serviceType: 'REPRINT',
                filePath: relativePrintPath,
                fileName: `Reprint-${job.token}`,
                copyCount,
                isColor: true,
                paperSize: job.paperSize,
                totalAmount: reprintAmount,
                paymentStatus: 'PENDING',
                printStatus: 'WAITING_FOR_PAYMENT',
            },
        });
        await this.prisma.reprintLog.create({
            data: { token: job.token, serviceType: 'DESIGN_STUDIO', jobId: job.id,
                kioskId: kiosk.deviceId, copyCount, amountPaid: 0,
                orderId: reprintOrder.id },
        }).catch(() => null);
        return {
            success: true,
            message: `${job.token} ডিজাইন রিপ্রিন্ট অর্ডারে যুক্ত হয়েছে। অনুগ্রহ করে পেমেন্ট সম্পন্ন করুন।`,
            reprintCount: updatedJob.reprintCount,
            orderId: reprintOrder.id,
            requiresPayment: true,
            totalAmount: reprintAmount,
            job: this.sanitize(updatedJob),
        };
    }
    async uploadOutput(jobId, deviceId, file, kind = 'print') {
        if (!file?.buffer?.length)
            throw new common_1.BadRequestException('Output file required');
        if (!['print', 'preview'].includes(kind)) {
            throw new common_1.BadRequestException(`Unknown output kind: ${kind}`);
        }
        const job = await this.prisma.designJob.findUnique({ where: { id: jobId } });
        if (!job)
            throw new common_1.NotFoundException('Job not found');
        if (deviceId && job.kioskId !== deviceId) {
            throw new common_1.ForbiddenException('Job belongs to another kiosk');
        }
        if (job.status === 'COMPLETED') {
            throw new common_1.BadRequestException('Job already completed; output upload refused');
        }
        const ext = (path.extname(file.originalname || '') || '').toLowerCase();
        const isPdf = file.buffer.subarray(0, 5).toString() === '%PDF-';
        const isJpg = file.buffer[0] === 0xff && file.buffer[1] === 0xd8;
        if (kind === 'preview' ? !(isJpg && ['.jpg', '.jpeg'].includes(ext))
            : !(isPdf && ext === '.pdf')) {
            throw new common_1.BadRequestException(kind === 'preview' ? 'Preview must be a JPEG' : 'Print file must be a PDF');
        }
        const key = `designs/${kind}/${jobId}_${Date.now()}${ext}`;
        if (this.storage)
            await this.storage.saveFile(key, file.buffer, file.mimetype);
        else {
            const abs = (0, path_util_1.toStorageAbsolutePath)(key);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, file.buffer);
        }
        const data = kind === 'preview'
            ? { previewImagePath: key }
            : { printFilePath: key, status: 'READY' };
        await this.prisma.designJob.update({ where: { id: jobId }, data });
        if (kind !== 'preview' && job.orderId) {
            await this.prisma.order.update({ where: { id: job.orderId },
                data: { filePath: key } }).catch(() => null);
            await this.printGateway.dispatchIfPaid?.({ ...job, orderId: job.orderId }, key, 'DESIGN_STUDIO')
                ?.catch(() => null);
        }
        return { success: true, jobId, kind, path: key };
    }
    async getTemplates() {
        const templates = [
            {
                id: 'ocean-luxury-card',
                name: 'Ocean Luxury Visiting Card',
                category: 'VISITING_CARD',
                serviceType: 'VISITING_CARD',
                thumbnailUrl: '/templates/cards/ocean-luxury.png',
                dimensions: { width: 3.5, height: 2, unit: 'inch', dpi: 300 },
                defaultPrice: 0,
                minQuantity: 100,
                fields: [
                    { key: 'companyName', label: 'প্রতিষ্ঠানের নাম', type: 'text', default: 'Tech Park BD' },
                    { key: 'ownerName', label: 'মালিকের নাম', type: 'text', default: 'রহিম চৌধুরী' },
                    { key: 'designation', label: 'পদবী', type: 'text', default: 'ব্যবস্থাপনা পরিচালক' },
                    { key: 'phone', label: 'মোবাইল নম্বর', type: 'text', default: '01700000000' },
                    { key: 'email', label: 'ইমেইল', type: 'email', default: 'info@techpark.com' },
                    { key: 'address', label: 'ঠিকানা', type: 'textarea', default: 'মতিঝিল বা/এ, ঢাকা' },
                ],
            },
            {
                id: 'minimal-corporate-card',
                name: 'Minimal Corporate Visiting Card',
                category: 'VISITING_CARD',
                serviceType: 'VISITING_CARD',
                thumbnailUrl: '/templates/cards/minimal-corporate.png',
                dimensions: { width: 3.5, height: 2, unit: 'inch', dpi: 300 },
                defaultPrice: 0,
                minQuantity: 100,
                fields: [
                    { key: 'companyName', label: 'Company Name', type: 'text' },
                    { key: 'ownerName', label: 'Full Name', type: 'text' },
                    { key: 'designation', label: 'Designation', type: 'text' },
                    { key: 'phone', label: 'Mobile Number', type: 'text' },
                    { key: 'email', label: 'Email', type: 'email' },
                ],
            },
            {
                id: 'school-student-id',
                name: 'School / College Student ID Card',
                category: 'ID_CARD_STUDENT',
                serviceType: 'ID_CARD_STUDENT',
                thumbnailUrl: '/templates/id-cards/student-id.png',
                dimensions: { width: 2.125, height: 3.37, unit: 'inch', dpi: 300 },
                defaultPrice: 0,
                minQuantity: 1,
                fields: [
                    { key: 'instituteName', label: 'শিক্ষা প্রতিষ্ঠানের নাম', type: 'text' },
                    { key: 'studentName', label: 'শিক্ষার্থীর নাম', type: 'text' },
                    { key: 'roll', label: 'রোল / আইডি', type: 'text' },
                    { key: 'className', label: 'শ্রেণী / বিভাগ', type: 'text' },
                    { key: 'bloodGroup', label: 'রক্তের গ্রুপ', type: 'text' },
                    { key: 'emergencyPhone', label: 'জরুরী যোগাযোগ', type: 'text' },
                ],
            },
            {
                id: 'corporate-office-id',
                name: 'Corporate Employee ID Card',
                category: 'ID_CARD_OFFICE',
                serviceType: 'ID_CARD_OFFICE',
                thumbnailUrl: '/templates/id-cards/office-id.png',
                dimensions: { width: 2.125, height: 3.37, unit: 'inch', dpi: 300 },
                defaultPrice: 0,
                minQuantity: 1,
                fields: [
                    { key: 'companyName', label: 'Company Name', type: 'text' },
                    { key: 'employeeName', label: 'Employee Name', type: 'text' },
                    { key: 'empId', label: 'Employee ID', type: 'text' },
                    { key: 'department', label: 'Department', type: 'text' },
                    { key: 'bloodGroup', label: 'Blood Group', type: 'text' },
                ],
            },
            {
                id: 'shop-opening-banner',
                name: 'Shop Opening & Promo Banner',
                category: 'BANNER',
                serviceType: 'BANNER',
                thumbnailUrl: '/templates/banners/shop-opening.png',
                dimensions: { width: 8, height: 3, unit: 'feet', dpi: 100 },
                defaultPrice: 0,
                minQuantity: 1,
                fields: [
                    { key: 'shopName', label: 'দোকান / শোরুমের নাম', type: 'text' },
                    { key: 'tagline', label: 'স্লোগান / অফার বার্তা', type: 'text' },
                    { key: 'openingDate', label: 'উদ্বোধনের তারিখ', type: 'text' },
                    { key: 'address', label: 'ঠিকানা', type: 'textarea' },
                    { key: 'phone', label: 'যোগাযোগ নম্বর', type: 'text' },
                ],
            },
            {
                id: 'standard-cash-memo',
                name: 'Standard Retail Cash Memo',
                category: 'CASH_MEMO',
                serviceType: 'CASH_MEMO',
                thumbnailUrl: '/templates/memos/cash-memo.png',
                dimensions: { width: 5.5, height: 8.5, unit: 'inch', dpi: 300 },
                defaultPrice: 0,
                minQuantity: 50,
                fields: [
                    { key: 'shopName', label: 'দোকানের নাম', type: 'text' },
                    { key: 'proprietor', label: 'প্রোপাইটর', type: 'text' },
                    { key: 'address', label: 'ঠিকানা', type: 'text' },
                    { key: 'phone', label: 'মোবাইল', type: 'text' },
                ],
            },
        ];
        const appConfig = await (0, app_config_1.loadAppConfig)(this.prisma);
        return templates.map((t) => ({
            ...t,
            minQuantity: (0, design_pricing_1.designMinQuantity)(t.serviceType),
            unitPrice: (0, design_pricing_1.designChargedUnitPrice)(t.serviceType, false, appConfig.designPrices[String(t.serviceType).toUpperCase()]),
            defaultPrice: (0, design_pricing_1.designChargedTotal)(t.serviceType, (0, design_pricing_1.designMinQuantity)(t.serviceType), false, appConfig.designPrices[String(t.serviceType).toUpperCase()]).totalAmount,
        }));
    }
};
exports.DesignStudioService = DesignStudioService;
exports.DesignStudioService = DesignStudioService = DesignStudioService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(3, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        print_gateway_1.PrintGateway,
        customer_service_1.CustomerService,
        storage_service_1.StorageService])
], DesignStudioService);
//# sourceMappingURL=design-studio.service.js.map