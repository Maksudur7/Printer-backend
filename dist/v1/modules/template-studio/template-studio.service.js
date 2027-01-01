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
var TemplateStudioService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.TemplateStudioService = void 0;
exports.designPageSizeMm = designPageSizeMm;
const common_1 = require("@nestjs/common");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const storage_service_1 = require("../../shared/storage/storage.service");
const print_gateway_1 = require("../print-gateway/print.gateway");
const customer_service_1 = require("../customer/customer.service");
const token_util_1 = require("../../common/utils/token.util");
const path_util_1 = require("../../common/utils/path.util");
const design_pricing_1 = require("../design-studio/design-pricing");
const templates_util_1 = require("../templates/templates.util");
const app_config_1 = require("../config/app-config");
const retention_1 = require("../../common/retention");
function designPageSizeMm(style) {
    const m = /@page[^{]*\{[^}]*size\s*:\s*([\d.]+)mm\s+([\d.]+)mm/i.exec(String(style ?? ''));
    return m ? { widthMm: Number(m[1]), heightMm: Number(m[2]) } : {};
}
let TemplateStudioService = TemplateStudioService_1 = class TemplateStudioService {
    prisma;
    printGateway;
    customerService;
    storage;
    logger = new common_1.Logger(TemplateStudioService_1.name);
    constructor(prisma, printGateway, customerService, storage) {
        this.prisma = prisma;
        this.printGateway = printGateway;
        this.customerService = customerService;
        this.storage = storage;
    }
    get templateJobs() {
        return this.prisma.templateJob;
    }
    async resolveKiosk(kioskIdInput) {
        const rawId = (kioskIdInput || '').trim();
        const kiosk = (await this.prisma.kiosk.findUnique({ where: { deviceId: rawId } })) ||
            (await this.prisma.kiosk.findUnique({ where: { id: rawId } }));
        if (!kiosk) {
            throw new common_1.BadRequestException(`সিস্টেমে কিওস্ক (${rawId}) নিবন্ধিত পাওয়া যায়নি`);
        }
        return kiosk;
    }
    sanitize(job) {
        if (!job)
            return job;
        const { customer, order, values, templateSnapshot, ...rest } = job;
        for (const k of Object.keys(rest))
            if (/Path$/.test(k))
                delete rest[k];
        return {
            ...rest,
            customer: customer ? { id: customer.id } : null,
            order: order
                ? {
                    id: order.id,
                    orderNumber: order.orderNumber,
                    paymentStatus: order.paymentStatus,
                    printStatus: order.printStatus,
                    totalAmount: order.totalAmount,
                }
                : null,
        };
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
    async createTemplateJob(dto) {
        const appConfig = await (0, app_config_1.assertServiceEnabled)(this.prisma, 'templates', dto.kioskId);
        const kiosk = await this.resolveKiosk(dto.kioskId);
        if (dto.clientRequestId) {
            const existing = await this.templateJobs
                .findUnique({
                where: { clientRequestId: dto.clientRequestId },
                include: { order: true },
            })
                .catch(() => null);
            if (existing) {
                if (existing.kioskId !== kiosk.deviceId ||
                    existing.templateSlug !== dto.slug) {
                    throw new common_1.ConflictException('clientRequestId already used for another order');
                }
                return {
                    success: true,
                    duplicate: true,
                    jobId: existing.id,
                    token: existing.token,
                    orderId: existing.orderId,
                    totalAmount: existing.totalAmount,
                    renderQueued: false,
                    job: this.sanitize(existing),
                };
            }
        }
        const template = await this.prisma.template
            ?.findFirst({ where: { slug: dto.slug, active: true } })
            .catch(() => null);
        if (!template) {
            throw new common_1.NotFoundException(`টেমপ্লেট "${dto.slug}" পাওয়া যায়নি বা বন্ধ আছে`);
        }
        const { values, errors } = (0, templates_util_1.validateTemplateValues)(template.fields, dto.values);
        if (errors.length) {
            throw new common_1.BadRequestException({
                message: 'টেমপ্লেটের তথ্য ঠিক করুন',
                errors,
            });
        }
        const photoData = new Map();
        for (const f of (Array.isArray(template.fields) ? template.fields : [])) {
            if (f?.type !== 'image')
                continue;
            const key = values[f.key];
            if (!key) {
                photoData.set(f.key, '');
                continue;
            }
            if (!this.storage)
                throw new common_1.BadRequestException('File storage is not configured');
            try {
                const buf = await this.storage.readFile(key);
                photoData.set(f.key, `data:image/jpeg;base64,${buf.toString('base64')}`);
            }
            catch {
                throw new common_1.BadRequestException('আপনার দেওয়া ছবিটি পাওয়া যায়নি। ছবিটি আবার দিন।');
            }
            values[f.key] = '';
        }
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
        const token = await (0, token_util_1.generateUniqueToken)('TP', async (t) => {
            const exists = await this.templateJobs
                .findUnique({ where: { token: t } })
                .catch(() => null);
            return !!exists;
        });
        const priced = (0, design_pricing_1.templateTotal)(template, Number(dto.copyCount) || 1, dto.isColor, appConfig);
        const paperSize = String(template.paper || 'A4');
        const orientation = template.orientation === 'landscape' ? 'landscape' : 'portrait';
        const order = await this.prisma.order.create({
            data: {
                kioskId: kiosk.deviceId,
                customerId: customer?.id ?? null,
                serviceType: 'TEMPLATE_STUDIO',
                fileName: `${template.slug}-${token}.pdf`,
                pageCount: 1,
                copyCount: priced.copyCount,
                isColor: !!dto.isColor,
                orientation,
                paperSize,
                totalAmount: priced.totalAmount,
                paymentStatus: 'PENDING',
                printStatus: 'WAITING_FOR_PAYMENT',
            },
        });
        const templateSnapshot = {
            slug: template.slug,
            category: template.category,
            subcategory: template.subcategory,
            language: template.language,
            title: template.title,
            fields: template.fields,
            body: [...photoData].reduce((body, [key, url]) => body.split(`{{${key}}}`).join(url), String(template.body)),
            style: template.style ?? '',
            paper: paperSize,
            ...designPageSizeMm(template.style),
            orientation,
            margins: template.margins ?? {},
            font: template.font ?? '',
            version: template.version ?? 1,
            assetPath: template.assetPath ?? null,
            assetKind: template.assetKind ?? null,
        };
        let job;
        try {
            job = await this.templateJobs.create({
                data: {
                    token,
                    orderId: order.id,
                    customerId: customer?.id ?? null,
                    kioskId: kiosk.deviceId,
                    templateId: template.id,
                    templateSlug: template.slug,
                    templateTitle: template.title,
                    templateSnapshot,
                    values,
                    copyCount: priced.copyCount,
                    isColor: !!dto.isColor,
                    paperSize,
                    orientation,
                    totalAmount: priced.totalAmount,
                    clientRequestId: dto.clientRequestId || null,
                    status: 'PENDING',
                },
            });
        }
        catch (err) {
            await this.prisma.order
                .delete({ where: { id: order.id } })
                .catch(() => null);
            if (dto.clientRequestId) {
                const winner = await this.templateJobs
                    .findUnique({
                    where: { clientRequestId: dto.clientRequestId },
                    include: { order: true },
                })
                    .catch(() => null);
                if (winner) {
                    return {
                        success: true,
                        duplicate: true,
                        jobId: winner.id,
                        token: winner.token,
                        orderId: winner.orderId,
                        totalAmount: winner.totalAmount,
                        renderQueued: false,
                        job: this.sanitize(winner),
                    };
                }
            }
            throw err;
        }
        return {
            success: true,
            jobId: job.id,
            token: job.token,
            orderId: order.id,
            customer: customer ? { id: customer.id } : null,
            totalAmount: priced.totalAmount,
            renderQueued: false,
            job: this.sanitize(job),
        };
    }
    async triggerRender(jobId, deviceId) {
        const job = await this.findById(jobId);
        if ((0, retention_1.detailsErased)(job.values, job.createdAt, 'documents')) {
            throw new common_1.BadRequestException(retention_1.DETAILS_ERASED_MESSAGE);
        }
        if (deviceId && job.kioskId !== deviceId) {
            throw new common_1.ForbiddenException('Job belongs to another kiosk');
        }
        if (!job.orderId || job.order?.paymentStatus !== 'COMPLETED') {
            throw new common_1.BadRequestException('পেমেন্ট সম্পন্ন না হলে রেন্ডার শুরু হবে না');
        }
        if (job.status === 'FAILED') {
            await this.templateJobs.updateMany({
                where: { id: jobId, status: 'FAILED' },
                data: { status: 'PENDING', error: null },
            });
            if (job.order?.printStatus === 'FAILED') {
                await this.prisma.order.update({
                    where: { id: job.orderId },
                    data: { printStatus: 'QUEUED' },
                }).catch(() => null);
            }
        }
        const renderQueued = await this.printGateway.dispatchTemplateRender(jobId);
        const fresh = await this.templateJobs.findUnique({ where: { id: jobId } });
        return {
            success: true,
            jobId,
            status: fresh?.status ?? job.status,
            renderQueued,
        };
    }
    async uploadOutput(jobId, deviceId, file, kind = 'output') {
        if (!file?.buffer?.length) {
            throw new common_1.BadRequestException('Output file required');
        }
        if (!['output', 'preview'].includes(kind)) {
            throw new common_1.BadRequestException(`Unknown output kind: ${kind}`);
        }
        const job = await this.templateJobs.findUnique({
            where: { id: jobId },
        });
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
        const isHtml = ['.html', '.htm'].includes(ext) &&
            /^\s*<!doctype html|^\s*<html/i.test(file.buffer.subarray(0, 512).toString('utf8'));
        const isJpg = file.buffer[0] === 0xff && file.buffer[1] === 0xd8;
        if (kind === 'preview'
            ? !(isJpg && ['.jpg', '.jpeg'].includes(ext))
            : !((isPdf && ext === '.pdf') || isHtml)) {
            throw new common_1.BadRequestException(kind === 'preview'
                ? 'Preview must be a JPEG'
                : 'Print file must be a PDF (or agent HTML fallback)');
        }
        if (kind === 'output' && job.status === 'READY' && job.outputFilePath) {
            return {
                success: true,
                duplicate: true,
                jobId,
                kind,
                path: job.outputFilePath,
            };
        }
        const key = `templates/${kind}/${jobId}_${Date.now()}${ext}`;
        if (this.storage) {
            await this.storage.saveFile(key, file.buffer, file.mimetype);
        }
        else {
            const abs = (0, path_util_1.toStorageAbsolutePath)(key);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, file.buffer);
        }
        if (kind === 'preview') {
            await this.templateJobs.update({
                where: { id: jobId },
                data: { previewImagePath: key },
            });
            return { success: true, jobId, kind, path: key };
        }
        if (isHtml) {
            await this.templateJobs.update({
                where: { id: jobId },
                data: {
                    outputFilePath: key,
                    status: 'FAILED',
                    error: 'Agent rendered HTML fallback, not a printable PDF',
                },
            });
            if (job.orderId) {
                await this.prisma.order.updateMany({
                    where: {
                        id: job.orderId,
                        paymentStatus: 'COMPLETED',
                        printStatus: { in: ['QUEUED', 'WAITING_FOR_PAYMENT'] },
                    },
                    data: { printStatus: 'FAILED' },
                }).catch(() => null);
            }
            return { success: true, jobId, kind, path: key, format: 'html' };
        }
        const updated = await this.templateJobs.update({
            where: { id: jobId },
            data: { outputFilePath: key, status: 'READY', error: null },
        });
        if (job.orderId) {
            await this.prisma.order
                .update({ where: { id: job.orderId }, data: { filePath: key } })
                .catch(() => null);
            await this.printGateway
                .dispatchIfPaid(updated, key, 'TEMPLATE_STUDIO')
                .catch(() => null);
        }
        return { success: true, jobId, kind, path: key, format: 'pdf' };
    }
    async findByToken(token) {
        return this.sanitize(await this.findByTokenRaw(token));
    }
    async findByTokenRaw(token) {
        const job = await this.templateJobs.findUnique({
            where: { token: (0, token_util_1.normalizeServiceToken)(token) },
            include: {
                customer: { select: { id: true, phone: true, name: true } },
                order: {
                    select: {
                        id: true,
                        orderNumber: true,
                        paymentStatus: true,
                        printStatus: true,
                        totalAmount: true,
                    },
                },
            },
        });
        if (!job)
            throw new common_1.NotFoundException(`Token ${token} পাওয়া যায়নি`);
        return job;
    }
    async findByIdPublic(jobId) {
        return this.sanitize(await this.findById(jobId));
    }
    async findById(jobId) {
        const job = await this.templateJobs.findUnique({
            where: { id: jobId },
            include: { customer: true, order: true },
        });
        if (!job)
            throw new common_1.NotFoundException(`Template Job ${jobId} পাওয়া যায়নি`);
        return job;
    }
    async reprint(token, dto) {
        const job = await this.findByTokenRaw(token);
        if (!['READY', 'PRINTING', 'COMPLETED'].includes(job.status)) {
            throw new common_1.BadRequestException(`Job is ${job.status}; it cannot be reprinted`);
        }
        if (!job.outputFilePath || !job.outputFilePath.endsWith('.pdf')) {
            throw new common_1.BadRequestException('প্রিন্ট PDF এখনও তৈরি হয়নি');
        }
        if (!this.fileAvailable(job.outputFilePath)) {
            throw new common_1.BadRequestException('প্রিন্ট PDF সার্ভারে খুঁজে পাওয়া যায়নি। পুনরায় রেন্ডার করতে হবে।');
        }
        const kiosk = await this.resolveKiosk(dto.kioskId || job.kioskId);
        await (0, app_config_1.assertShopOrderAllowed)(this.prisma, kiosk.deviceId, 'reprint');
        const appConfig = await (0, app_config_1.loadAppConfigStrict)(this.prisma, kiosk.deviceId);
        const priced = (0, design_pricing_1.templateTotal)(job.templateSnapshot ?? {}, Number(dto.copyCount) || job.copyCount || 1, job.isColor, appConfig);
        const updatedJob = await this.templateJobs.update({
            where: { token: job.token },
            data: { reprintCount: { increment: 1 }, lastReprintAt: new Date() },
        });
        const reprintOrder = await this.prisma.order.create({
            data: {
                kioskId: kiosk.deviceId,
                customerId: job.customerId,
                serviceType: 'REPRINT',
                filePath: job.outputFilePath,
                fileName: `Reprint-${job.token}.pdf`,
                pageCount: 1,
                copyCount: priced.copyCount,
                isColor: job.isColor,
                orientation: job.orientation,
                paperSize: job.paperSize,
                totalAmount: priced.totalAmount,
                paymentStatus: 'PENDING',
                printStatus: 'WAITING_FOR_PAYMENT',
            },
        });
        await this.prisma.reprintLog
            .create({
            data: {
                token: job.token,
                serviceType: 'TEMPLATE_STUDIO',
                jobId: job.id,
                kioskId: kiosk.deviceId,
                copyCount: priced.copyCount,
                amountPaid: 0,
                orderId: reprintOrder.id,
            },
        })
            .catch(() => null);
        return {
            success: true,
            message: `${job.token} রিপ্রিন্ট অর্ডারে যুক্ত হয়েছে। অনুগ্রহ করে পেমেন্ট সম্পন্ন করুন।`,
            reprintCount: updatedJob.reprintCount,
            orderId: reprintOrder.id,
            requiresPayment: true,
            totalAmount: priced.totalAmount,
            job: this.sanitize(updatedJob),
        };
    }
};
exports.TemplateStudioService = TemplateStudioService;
exports.TemplateStudioService = TemplateStudioService = TemplateStudioService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(3, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        print_gateway_1.PrintGateway,
        customer_service_1.CustomerService,
        storage_service_1.StorageService])
], TemplateStudioService);
//# sourceMappingURL=template-studio.service.js.map