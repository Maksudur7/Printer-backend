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
var DocumentStudioService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DocumentStudioService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const print_gateway_1 = require("../print-gateway/print.gateway");
const customer_service_1 = require("../customer/customer.service");
const token_util_1 = require("../../common/utils/token.util");
const path_util_1 = require("../../common/utils/path.util");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const storage_service_1 = require("../../shared/storage/storage.service");
const design_pricing_1 = require("../design-studio/design-pricing");
const app_config_1 = require("../config/app-config");
const retention_1 = require("../../common/retention");
let DocumentStudioService = DocumentStudioService_1 = class DocumentStudioService {
    prisma;
    printGateway;
    customerService;
    storage;
    logger = new common_1.Logger(DocumentStudioService_1.name);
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
    async createDocumentJob(dto) {
        const appConfig = await (0, app_config_1.assertServiceEnabled)(this.prisma, 'document', dto.kioskId);
        this.assertDataSize(dto.docData);
        const d = dto.docData;
        const partyName = (x) => typeof x === 'string' ? x : x?.name;
        if (dto.docType === 'CV_RESUME' &&
            !String(d.personal?.name || d.fullName || d.name || '').trim()) {
            throw new common_1.BadRequestException('CV-এর জন্য নাম আবশ্যক');
        }
        if ((dto.docType === 'LEGAL_DEED' || dto.docType === 'AFFIDAVIT') &&
            !String(partyName(d.firstParty) || partyName(d.deponent) || '').trim()) {
            throw new common_1.BadRequestException('১ম পক্ষের নাম আবশ্যক');
        }
        if ((dto.docType === 'GENERAL_TYPING' || dto.docType === 'GOVT_FORM') &&
            !String(d.body || d.content || d.title || '').trim()) {
            throw new common_1.BadRequestException('ডকুমেন্টের বিষয়বস্তু আবশ্যক');
        }
        const paperSize = (0, design_pricing_1.normalizeDocumentPaper)(dto.paperSize);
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
        const token = await (0, token_util_1.generateUniqueToken)('DC', async (t) => {
            const exists = await this.prisma.documentJob.findUnique({
                where: { token: t },
            });
            return !!exists;
        });
        const priced = (0, design_pricing_1.documentTotal)(dto.docType, Number(dto.pageCount) || 1, Number(dto.copyCount) || 1, dto.isColor, appConfig.documentPrices[String(dto.docType).toUpperCase()]);
        const pageCount = priced.pageCount;
        const copyCount = priced.copyCount;
        const totalAmount = priced.totalAmount;
        const order = await this.prisma.order.create({
            data: {
                kioskId: kiosk.deviceId,
                customerId: customer?.id ?? null,
                serviceType: 'DOCUMENT_SERVICE',
                fileName: `${dto.docType}-${token}.pdf`,
                pageCount,
                copyCount,
                isColor: !!dto.isColor,
                paperSize,
                totalAmount,
                paymentStatus: 'PENDING',
                printStatus: 'WAITING_FOR_PAYMENT',
            },
        });
        const documentJob = await this.prisma.documentJob.create({
            data: {
                token,
                orderId: order.id,
                customerId: customer?.id ?? null,
                kioskId: kiosk.deviceId,
                docType: dto.docType,
                docData: dto.docData,
                pageCount,
                copyCount,
                isColor: !!dto.isColor,
                paperSize,
                totalAmount,
                status: 'GENERATING',
            },
        });
        const renderQueued = this.printGateway.emitToKiosk(kiosk.deviceId, 'render_document_job', {
            jobId: documentJob.id,
            token: documentJob.token,
            orderId: order.id,
            docType: documentJob.docType,
            docData: documentJob.docData,
            pageCount: documentJob.pageCount,
            copyCount: documentJob.copyCount,
            isColor: documentJob.isColor,
            paperSize: documentJob.paperSize,
        });
        return {
            success: true,
            jobId: documentJob.id,
            token: documentJob.token,
            orderId: order.id,
            customer: customer ? { id: customer.id } : null,
            totalAmount,
            renderQueued,
            job: this.sanitize(documentJob),
        };
    }
    async triggerRender(jobId) {
        const job = await this.findById(jobId);
        if ((0, retention_1.detailsErased)(job.docData, job.createdAt, 'documents')) {
            throw new common_1.BadRequestException(retention_1.DETAILS_ERASED_MESSAGE);
        }
        const kiosk = await this.resolveKiosk(job.kioskId);
        await this.prisma.documentJob.update({
            where: { id: jobId },
            data: { status: 'GENERATING' },
        });
        const renderQueued = this.printGateway.emitToKiosk(kiosk.deviceId, 'render_document_job', {
            jobId: job.id,
            token: job.token,
            orderId: job.orderId,
            docType: job.docType,
            docData: job.docData,
            pageCount: job.pageCount,
            copyCount: job.copyCount,
            isColor: job.isColor,
            paperSize: job.paperSize,
        });
        return {
            success: true,
            message: 'ডকুমেন্ট জেনারেশন শুরু হয়েছে',
            jobId: job.id,
            status: 'GENERATING',
            renderQueued,
        };
    }
    async findByToken(token) {
        return this.sanitize(await this.findByTokenRaw(token));
    }
    async findByTokenRaw(token) {
        const job = await this.prisma.documentJob.findUnique({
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
        const job = await this.prisma.documentJob.findUnique({
            where: { id: jobId },
            include: {
                customer: true,
                order: true,
            },
        });
        if (!job) {
            throw new common_1.NotFoundException(`Document Job ${jobId} পাওয়া যায়নি`);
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
        const relativePrintPath = job.outputFilePath;
        if (!relativePrintPath) {
            throw new common_1.BadRequestException('ডকুমেন্টটি এখনও জেনারেট সম্পন্ন হয়নি বা প্রিন্ট PDF অনুপস্থিত');
        }
        if (!this.fileAvailable(relativePrintPath)) {
            throw new common_1.BadRequestException('ডকুমেন্ট PDF সার্ভারে খুঁজে পাওয়া যায়নি। পুনরায় জেনারেট করতে হবে।');
        }
        const appConfig = await (0, app_config_1.loadAppConfigStrict)(this.prisma, kiosk.deviceId);
        const priced = (0, design_pricing_1.documentTotal)(job.docType, job.pageCount || 1, Number(dto.copyCount) || job.copyCount || 1, job.isColor, appConfig.documentPrices[String(job.docType).toUpperCase()]);
        const copyCount = priced.copyCount;
        const reprintAmount = priced.totalAmount;
        const updatedJob = await this.prisma.documentJob.update({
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
                fileName: `Reprint-${job.token}.pdf`,
                pageCount: job.pageCount,
                copyCount,
                isColor: job.isColor,
                paperSize: job.paperSize,
                totalAmount: reprintAmount,
                paymentStatus: 'PENDING',
                printStatus: 'WAITING_FOR_PAYMENT',
            },
        });
        await this.prisma.reprintLog.create({
            data: { token: job.token, serviceType: 'DOCUMENT_SERVICE', jobId: job.id,
                kioskId: kiosk.deviceId, copyCount, amountPaid: 0,
                orderId: reprintOrder.id },
        }).catch(() => null);
        return {
            success: true,
            message: `${job.token} ডকুমেন্ট রিপ্রিন্ট অর্ডারে যুক্ত হয়েছে। অনুগ্রহ করে পেমেন্ট সম্পন্ন করুন।`,
            reprintCount: updatedJob.reprintCount,
            orderId: reprintOrder.id,
            requiresPayment: true,
            totalAmount: reprintAmount,
            job: this.sanitize(updatedJob),
        };
    }
    async uploadOutput(jobId, deviceId, file, kind = 'output') {
        if (!file?.buffer?.length)
            throw new common_1.BadRequestException('Output file required');
        if (!['output', 'preview'].includes(kind)) {
            throw new common_1.BadRequestException(`Unknown output kind: ${kind}`);
        }
        const job = await this.prisma.documentJob.findUnique({ where: { id: jobId } });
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
        const key = `documents/${kind}/${jobId}_${Date.now()}${ext}`;
        if (this.storage)
            await this.storage.saveFile(key, file.buffer, file.mimetype);
        else {
            const abs = (0, path_util_1.toStorageAbsolutePath)(key);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, file.buffer);
        }
        const data = kind === 'preview'
            ? { previewImagePath: key }
            : { outputFilePath: key, status: 'READY' };
        await this.prisma.documentJob.update({ where: { id: jobId }, data });
        if (kind !== 'preview' && job.orderId) {
            await this.prisma.order.update({ where: { id: job.orderId },
                data: { filePath: key } }).catch(() => null);
            await this.printGateway.dispatchIfPaid?.({ ...job, orderId: job.orderId }, key, 'DOCUMENT_SERVICE')
                ?.catch(() => null);
        }
        return { success: true, jobId, kind, path: key };
    }
    async getTypes() {
        const appConfig = await (0, app_config_1.loadAppConfig)(this.prisma);
        const types = [
            {
                type: 'CV_RESUME',
                title: 'Professional CV / Resume',
                bengaliTitle: 'প্রফেশনাল জীবনবৃত্তান্ত / সিভি',
                description: 'আন্তর্জাতিক মানসম্মত এক বা দুই পাতার জব সিভি',
                defaultPricePerPage: 0,
            },
            {
                type: 'BIODATA',
                title: 'Marriage Biodata',
                bengaliTitle: 'বিবাহের বায়োডাটা (পাত্র / পাত্রী)',
                description: 'ইসলামিক ও আধুনিক ফরম্যাটে রঙিন আকর্ষণীয় বায়োডাটা',
                defaultPricePerPage: 0,
            },
            {
                type: 'LEGAL_DEED',
                title: 'Legal Deed / Agreement',
                bengaliTitle: 'আইনি চুক্তিপত্র / দলিলের বয়ান',
                description: '১০০/৩০০ টাকার স্ট্যাম্পের ফরম্যাট অনুসারে চুক্তিপত্র',
                defaultPricePerPage: 0,
            },
            {
                type: 'AFFIDAVIT',
                title: 'Court Affidavit',
                bengaliTitle: 'হলফনামা / এফিডেভিট',
                description: 'নাম পরিবর্তন, বয়স সংশোধন বা সত্যায়িত হলফনামা',
                defaultPricePerPage: 0,
            },
            {
                type: 'GENERAL_TYPING',
                title: 'General English / Bangla Typing',
                bengaliTitle: 'সাধারণ বাংলা ও ইংরেজি টাইপিং',
                description: 'আবেদনপত্র, দরখাস্ত বা প্রাতিষ্ঠানিক চিঠি',
                defaultPricePerPage: 0,
            },
            {
                type: 'GOVT_FORM',
                title: 'Government Forms Composition',
                bengaliTitle: 'সরকারি ফরম ও প্রত্যয়নপত্র',
                description: 'নাগরিক সনদ, প্রত্যয়ন ও সরকারি বিভিন্ন ফরম',
                defaultPricePerPage: 0,
            },
        ];
        return types.map((t) => ({
            ...t,
            defaultPricePerPage: (0, design_pricing_1.documentTotal)(t.type, 1, 1, false, appConfig.documentPrices[String(t.type).toUpperCase()]).unitPrice,
        }));
    }
};
exports.DocumentStudioService = DocumentStudioService;
exports.DocumentStudioService = DocumentStudioService = DocumentStudioService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(3, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        print_gateway_1.PrintGateway,
        customer_service_1.CustomerService,
        storage_service_1.StorageService])
], DocumentStudioService);
//# sourceMappingURL=document-studio.service.js.map