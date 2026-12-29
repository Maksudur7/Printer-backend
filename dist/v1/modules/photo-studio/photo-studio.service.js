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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var PhotoStudioService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PhotoStudioService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const print_gateway_1 = require("../print-gateway/print.gateway");
const customer_service_1 = require("../customer/customer.service");
const token_util_1 = require("../../common/utils/token.util");
const path_util_1 = require("../../common/utils/path.util");
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const sharp_1 = __importDefault(require("sharp"));
const sheetGenerator_1 = require("./sheetGenerator");
const layoutEngine_1 = require("./layoutEngine");
const studio_pricing_1 = require("./studio-pricing");
const money_1 = require("../../common/money");
const storage_service_1 = require("../../shared/storage/storage.service");
const image_upload_util_1 = require("../../common/utils/image-upload.util");
const common_2 = require("@nestjs/common");
const app_config_1 = require("../config/app-config");
const shop_config_1 = require("../config/shop-config");
const STALLED_PHOTO_MINUTES = 10;
let PhotoStudioService = PhotoStudioService_1 = class PhotoStudioService {
    prisma;
    printGateway;
    customerService;
    storage;
    logger = new common_1.Logger(PhotoStudioService_1.name);
    aiProxyInFlight = 0;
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
    async createPhotoJob(dto, file) {
        if (!file) {
            throw new common_1.BadRequestException('ছবি আপলোড করা বাধ্যতামূলক');
        }
        let appConfig;
        try {
            appConfig = await (0, app_config_1.assertServiceEnabled)(this.prisma, 'photo', dto.kioskId);
            if ((0, app_config_1.isSuitRequested)(dto.suitType) && !appConfig.services.suit) {
                await (0, app_config_1.assertServiceEnabled)(this.prisma, 'suit', dto.kioskId);
            }
        }
        catch (err) {
            if (file.path)
                fs.promises.unlink(file.path).catch(() => null);
            throw err;
        }
        const kiosk = await this.resolveKiosk(dto.kioskId);
        try {
            await (0, image_upload_util_1.convertHeicFileInPlace)(file);
        }
        catch (err) {
            if (file.path)
                fs.promises.unlink(file.path).catch(() => null);
            throw err;
        }
        {
            const head = file.buffer
                ? file.buffer.subarray(0, 64)
                : file.path && fs.existsSync(file.path)
                    ? (() => {
                        const buf = Buffer.alloc(64);
                        const fd = fs.openSync(file.path, 'r');
                        try {
                            return buf.subarray(0, fs.readSync(fd, buf, 0, 64, 0));
                        }
                        finally {
                            fs.closeSync(fd);
                        }
                    })()
                    : null;
            const format = (0, image_upload_util_1.sniffImageFormat)(head);
            if (!format || format === 'gif' || format === 'tiff' || format === 'heif') {
                if (file.path)
                    fs.promises.unlink(file.path).catch(() => null);
                throw new common_1.BadRequestException('ছবির ফাইলটি পড়া যাচ্ছে না (JPG, PNG, WEBP, BMP বা HEIC/HEIF দিন)');
            }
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
        const token = await (0, token_util_1.generateUniqueToken)('PH', async (t) => {
            const exists = await this.prisma.photoJob.findUnique({
                where: { token: t },
            });
            return !!exists;
        });
        const now = new Date();
        const dateDir = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
        const targetDir = path.resolve(process.cwd(), 'uploads', 'photos', 'originals', dateDir);
        const thumbDir = path.resolve(process.cwd(), 'uploads', 'photos', 'thumbnails', dateDir);
        fs.mkdirSync(targetDir, { recursive: true });
        fs.mkdirSync(thumbDir, { recursive: true });
        const rawExt = path.extname(file.originalname || '').toLowerCase();
        const fileExt = ['.jpg', '.jpeg', '.png', '.webp', '.bmp'].includes(rawExt)
            ? rawExt : '.jpg';
        const baseFilename = `${token}_orig${fileExt}`;
        const finalOriginalFullPath = path.join(targetDir, baseFilename);
        if (file.path && file.path !== finalOriginalFullPath) {
            try {
                fs.renameSync(file.path, finalOriginalFullPath);
            }
            catch {
                fs.copyFileSync(file.path, finalOriginalFullPath);
            }
        }
        else if (file.buffer) {
            fs.writeFileSync(finalOriginalFullPath, file.buffer);
        }
        const thumbFilename = `${token}_thumb.jpg`;
        const finalThumbFullPath = path.join(thumbDir, thumbFilename);
        let thumbnailStoredPath = null;
        try {
            await (0, sharp_1.default)(finalOriginalFullPath)
                .resize(300, 300, { fit: 'inside', withoutEnlargement: true })
                .jpeg({ quality: 80 })
                .toFile(finalThumbFullPath);
            thumbnailStoredPath = (0, path_util_1.toStorageRelativePath)(finalThumbFullPath);
        }
        catch (sharpError) {
            this.logger.warn(`Thumbnail generation failed: ${sharpError.message}. Using original.`);
            thumbnailStoredPath = (0, path_util_1.toStorageRelativePath)(finalOriginalFullPath);
        }
        const originalImagePath = (0, path_util_1.toStorageRelativePath)(finalOriginalFullPath);
        let restoreImagePath = null;
        const restore = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dto.restoreImage || '');
        if (dto.needsReview === 'true' && restore) {
            const bytes = Buffer.from(restore[1], 'base64');
            if ((0, image_upload_util_1.sniffImageFormat)(bytes.subarray(0, 64)) === 'jpeg') {
                const full = path.join(targetDir, `${token}_restore.jpg`);
                fs.writeFileSync(full, bytes);
                restoreImagePath = (0, path_util_1.toStorageRelativePath)(full);
            }
        }
        if (this.storage?.s3Configured?.()) {
            await this.storage.saveFile(originalImagePath, fs.readFileSync(finalOriginalFullPath), fileExt === '.png' ? 'image/png' : 'image/jpeg');
            if (restoreImagePath) {
                await this.storage.saveFile(restoreImagePath, fs.readFileSync(path.join(targetDir, `${token}_restore.jpg`)), 'image/jpeg');
            }
        }
        const copyCount = (0, studio_pricing_1.clampCopies)(dto.copyCount);
        const settings = (0, studio_pricing_1.resolvePhotoOrderSettings)(dto);
        const base4R = appConfig.photo4RPrice;
        const unitPrice = (0, studio_pricing_1.studioUnitPrice)(base4R, settings.preset || settings.govtPreset || settings.layoutPreset || settings.photoCategory, settings.sheetSize);
        const totalAmount = (0, money_1.mulQty)(unitPrice, copyCount);
        const order = await this.prisma.order.create({
            data: {
                kioskId: kiosk.deviceId,
                customerId: customer?.id ?? null,
                serviceType: 'PHOTO_STUDIO',
                filePath: null,
                fileUrl: null,
                fileName: file.originalname,
                copyCount,
                isColor: true,
                paperSize: settings.sheetSize,
                totalAmount,
                paymentStatus: 'PENDING',
                printStatus: 'WAITING_FOR_PAYMENT',
            },
        });
        const preEdited = dto.preEdited === 'true';
        const photoJob = await this.prisma.photoJob.create({
            data: {
                token,
                orderId: order.id,
                customerId: customer?.id ?? null,
                kioskId: kiosk.deviceId,
                originalImagePath,
                thumbnailPath: thumbnailStoredPath,
                bgColor: dto.bgColor || '#FFFFFF',
                bgRemoved: !preEdited,
                previewFlagged: dto.needsReview === 'true',
                restoreImagePath,
                suitType: dto.suitType || 'none',
                layoutPreset: settings.layoutPreset,
                govtPreset: settings.govtPreset,
                brightness: Number(dto.brightness) || 0,
                contrast: Number(dto.contrast) || 0,
                saturation: Number(dto.saturation) || 0,
                sharpness: Number(dto.sharpness) || 0,
                smoothing: Number(dto.smoothing) || 0,
                paperType: dto.paperType || 'GLOSSY',
                copyCount,
                unitPrice,
                totalAmount,
                printerName: dto.printerName || null,
                status: 'PROCESSING',
            },
        });
        this.sendToShop(kiosk.deviceId, {
            jobId: photoJob.id,
            token: photoJob.token,
            orderId: order.id,
            imagePath: originalImagePath,
            absoluteImagePath: finalOriginalFullPath,
            settings: {
                bgColor: photoJob.bgColor,
                bgRemoved: photoJob.bgRemoved,
                suitType: photoJob.suitType,
                brightness: photoJob.brightness,
                contrast: photoJob.contrast,
                saturation: photoJob.saturation,
                sharpness: photoJob.sharpness,
                smoothing: photoJob.smoothing,
                layoutPreset: photoJob.layoutPreset,
                govtPreset: photoJob.govtPreset,
                preset: settings.preset,
                photoType: settings.photoType,
                backdropStyle: settings.backdropStyle,
                paper: settings.paper,
                photoCategory: settings.photoCategory,
                customWidthMm: dto.customWidthMm ? Number(dto.customWidthMm) : undefined,
                customHeightMm: dto.customHeightMm ? Number(dto.customHeightMm) : undefined,
                sheetSize: settings.sheetSize,
                copyCount,
                autoCorrect: !preEdited && dto.autoCorrect !== false,
            },
        });
        return {
            success: true,
            totalAmount,
            jobId: photoJob.id,
            token: photoJob.token,
            orderId: order.id,
            customer: customer ? { id: customer.id } : null,
            job: this.sanitizePublic(photoJob),
        };
    }
    sendToShop(deviceId, payload) {
        if (payload.settings?.bgRemoved === false)
            payload.settings.suitType = 'none';
        if (payload.imagePath && this.storage) {
            payload.imageUrl = this.storage.getSignedUrl(payload.imagePath, 6 * 3600, deviceId);
        }
        return this.printGateway.emitToKiosk(deviceId, 'process_photo_job', payload);
    }
    async findByToken(token) {
        return this.sanitizePublic(await this.findByTokenRaw(token));
    }
    sanitizePublic(job) {
        if (!job)
            return job;
        const { customer, order, ...rest } = job;
        for (const k of Object.keys(rest))
            if (/Path$/.test(k))
                delete rest[k];
        return { ...rest,
            customer: customer ? { id: customer.id } : null,
            order: order ? { id: order.id, orderNumber: order.orderNumber,
                paymentStatus: order.paymentStatus, printStatus: order.printStatus,
                totalAmount: order.totalAmount } : null };
    }
    async findByIdPublic(jobId) {
        return this.sanitizePublic(await this.findById(jobId));
    }
    async findByTokenRaw(token) {
        const job = await this.prisma.photoJob.findUnique({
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
    async findById(jobId) {
        const job = await this.prisma.photoJob.findUnique({
            where: { id: jobId },
            include: {
                customer: true,
                order: true,
            },
        });
        if (!job) {
            throw new common_1.NotFoundException(`Photo Job ${jobId} পাওয়া যায়নি`);
        }
        return job;
    }
    async uploadStudioOutput(jobId, deviceId, file, kind = 'sheet', needsReview) {
        if (!file?.buffer?.length)
            throw new common_1.BadRequestException('Output file required');
        if (!['sheet', 'processed', 'thumbnail'].includes(kind)) {
            throw new common_1.BadRequestException(`Unknown output kind: ${kind}`);
        }
        const job = await this.prisma.photoJob.findUnique({ where: { id: jobId } });
        if (!job)
            throw new common_1.NotFoundException(`Photo Job ${jobId} not found`);
        if (deviceId && job.kioskId !== deviceId) {
            throw new common_1.ForbiddenException('Job belongs to another kiosk');
        }
        if (['REJECTED', 'COMPLETED'].includes(job.status)) {
            throw new common_1.ConflictException(`Photo job is ${job.status}; output upload refused`);
        }
        const ext = (path.extname(file.originalname || '') || '.jpg').toLowerCase();
        if (!['.jpg', '.jpeg', '.png', '.webp', '.pdf'].includes(ext)) {
            throw new common_1.BadRequestException('Only jpg/png/webp/pdf output accepted');
        }
        const folder = kind === 'processed'
            ? 'photos/processed'
            : kind === 'thumbnail'
                ? 'photos/thumbnails'
                : 'photos/sheets';
        const key = `${folder}/${jobId}_${Date.now()}${ext}`;
        if (this.storage) {
            await this.storage.saveFile(key, file.buffer, file.mimetype);
        }
        else {
            const abs = (0, path_util_1.toStorageAbsolutePath)(key);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, file.buffer);
        }
        const data = kind === 'processed'
            ? { processedImagePath: key }
            : kind === 'thumbnail'
                ? { thumbnailPath: key }
                : { sheetImagePath: key };
        const flagged = needsReview || job.previewFlagged === true;
        if (flagged)
            data.status = 'NEEDS_REVIEW';
        else if (kind === 'sheet')
            data.status = 'READY';
        const updated = await this.prisma.photoJob.update({
            where: { id: jobId },
            data,
        });
        const printKey = kind === 'sheet' ? key : null;
        if (job.orderId && printKey) {
            await this.prisma.order.update({ where: { id: job.orderId },
                data: { filePath: printKey } }).catch(() => null);
        }
        if (printKey && !flagged && updated.status === 'READY') {
            await this.printGateway.dispatchIfPaid?.({ ...job, orderId: job.orderId }, printKey, 'PHOTO_STUDIO')
                ?.catch(() => null);
        }
        return { success: true, jobId, kind, path: key, status: updated.status,
            needsReview: updated.status === 'NEEDS_REVIEW',
            downloadUrl: this.storage?.getSignedUrl(key, 3600, job.kioskId) || null };
    }
    signedPreviewUrl(relPath, kioskId) {
        if (!relPath || !this.storage)
            return null;
        const clean = String(relPath).replace(/\\/g, '/')
            .replace(/^.*\/uploads\//, '').replace(/^\.?\/?uploads\//, '');
        try {
            return this.storage.getSignedUrl(clean, 3600, kioskId);
        }
        catch {
            return null;
        }
    }
    reviewJobView(job) {
        return {
            id: job.id,
            token: job.token,
            status: job.status,
            kioskId: job.kioskId,
            preset: job.govtPreset || job.layoutPreset,
            layoutPreset: job.layoutPreset,
            copyCount: job.copyCount,
            unitPrice: job.unitPrice,
            totalAmount: job.totalAmount,
            paperType: job.paperType,
            customerName: job.customer?.name ?? null,
            customerPhone: job.customer?.phone ?? null,
            orderId: job.orderId ?? job.order?.id ?? null,
            orderNumber: job.order?.orderNumber ?? null,
            paymentStatus: job.order?.paymentStatus ?? null,
            printStatus: job.order?.printStatus ?? null,
            previewUrl: this.signedPreviewUrl(job.sheetImagePath || job.processedImagePath || job.thumbnailPath ||
                job.originalImagePath, job.kioskId),
            processedUrl: this.signedPreviewUrl(job.processedImagePath, job.kioskId),
            sheetUrl: this.signedPreviewUrl(job.sheetImagePath, job.kioskId),
            originalUrl: this.signedPreviewUrl(job.originalImagePath, job.kioskId),
            restoreUrl: this.signedPreviewUrl(job.restoreImagePath, job.kioskId),
            bgColor: job.bgColor ?? '#FFFFFF',
            bgRemoved: job.bgRemoved !== false,
            createdAt: job.createdAt,
            updatedAt: job.updatedAt,
        };
    }
    async listNeedsReview(kioskScope) {
        const scope = kioskScope ? { kioskId: kioskScope } : {};
        const include = {
            customer: { select: { name: true, phone: true } },
            order: {
                select: {
                    id: true, orderNumber: true, paymentStatus: true,
                    printStatus: true, totalAmount: true, paperSize: true,
                },
            },
        };
        const jobs = await this.prisma.photoJob.findMany({
            where: { status: 'NEEDS_REVIEW', ...scope },
            include,
            orderBy: { createdAt: 'asc' },
            take: 100,
        });
        const cutoff = new Date(Date.now() - STALLED_PHOTO_MINUTES * 60_000);
        const stalled = await this.prisma.photoJob.findMany({
            where: {
                ...scope,
                order: { paymentStatus: 'COMPLETED', printStatus: { not: 'COMPLETED' } },
                OR: [
                    { status: 'FAILED' },
                    { status: 'PROCESSING', updatedAt: { lt: cutoff } },
                ],
            },
            include,
            orderBy: { createdAt: 'asc' },
            take: 100,
        });
        return {
            jobs: jobs.map((j) => this.reviewJobView(j)),
            count: jobs.length,
            stalled: stalled.map((j) => this.reviewJobView(j)),
        };
    }
    async loadReviewJob(jobId, kioskScope) {
        const job = await this.prisma.photoJob.findUnique({
            where: { id: jobId },
            include: {
                customer: { select: { name: true, phone: true } },
                order: true,
            },
        });
        if (!job)
            throw new common_1.NotFoundException(`Photo Job ${jobId} not found`);
        if (kioskScope && job.kioskId !== kioskScope) {
            throw new common_1.ForbiddenException('Job belongs to another kiosk');
        }
        return job;
    }
    async approveReviewJob(jobId, kioskScope) {
        const job = await this.loadReviewJob(jobId, kioskScope);
        if (job.status === 'NEEDS_REVIEW' &&
            !(job.sheetImagePath || job.processedImagePath)) {
            throw new common_1.ConflictException('This photo has no processed sheet yet; process it again before approving');
        }
        const claimed = await this.prisma.photoJob.updateMany({
            where: { id: jobId, status: 'NEEDS_REVIEW' },
            data: { status: 'READY', previewFlagged: false },
        });
        if (claimed.count === 0) {
            const fresh = await this.loadReviewJob(jobId, kioskScope);
            if (['READY', 'PRINTING', 'COMPLETED'].includes(fresh.status)) {
                return {
                    success: true, alreadyApproved: true, dispatched: false,
                    status: fresh.status, job: this.reviewJobView(fresh),
                };
            }
            throw new common_1.ConflictException(`Photo job is ${fresh.status}; only NEEDS_REVIEW jobs can be approved`);
        }
        let dispatched = false;
        let queued = false;
        const order = job.orderId
            ? await this.prisma.order.findUnique({ where: { id: job.orderId } })
            : null;
        const alreadyPrinted = Boolean(order?.printStatus && ['PRINTING', 'COMPLETED'].includes(order.printStatus));
        if (order?.paymentStatus === 'COMPLETED' && !alreadyPrinted) {
            ({ dispatched, queued } = await this.dispatchApprovedPrint(job, order));
        }
        const fresh = await this.loadReviewJob(jobId, kioskScope);
        return {
            success: true,
            alreadyApproved: false,
            dispatched,
            queued,
            awaitingPayment: !order || order.paymentStatus !== 'COMPLETED',
            alreadyPrinted,
            status: fresh.status,
            job: this.reviewJobView(fresh),
        };
    }
    async touchUp(jobId, file, kioskScope) {
        if (!file?.buffer?.length)
            throw new common_1.BadRequestException('ছবি দিন');
        const job = await this.loadReviewJob(jobId, kioskScope);
        if (job.status !== 'NEEDS_REVIEW') {
            throw new common_1.ConflictException(`Photo job is ${job.status}; only NEEDS_REVIEW jobs can be touched up`);
        }
        const format = (0, image_upload_util_1.sniffImageFormat)(file.buffer.subarray(0, 64));
        if (format !== 'jpeg' && format !== 'png') {
            throw new common_1.BadRequestException('Only a JPG or PNG picture is accepted');
        }
        const day = new Date().toISOString().slice(0, 10).replace(/-/g, '/');
        const key = `photos/originals/${day}/${job.token}_touch_${Date.now()}.${format === 'png' ? 'png' : 'jpg'}`;
        if (this.storage) {
            await this.storage.saveFile(key, file.buffer, file.mimetype);
        }
        else {
            const abs = (0, path_util_1.toStorageAbsolutePath)(key);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, file.buffer);
        }
        await this.prisma.photoJob.update({
            where: { id: jobId },
            data: {
                originalImagePath: key,
                sheetImagePath: null,
                processedImagePath: null,
                bgRemoved: false,
                previewFlagged: false,
                brightness: 0, contrast: 0, saturation: 0, sharpness: 0, smoothing: 0,
                status: 'PROCESSING',
            },
        });
        if (job.orderId) {
            await this.prisma.order.update({
                where: { id: job.orderId }, data: { filePath: null },
            }).catch(() => null);
        }
        await this.triggerProcessing(jobId);
        return { success: true, jobId, status: 'PROCESSING' };
    }
    async rejectReviewJob(jobId, kioskScope, reason) {
        const job = await this.loadReviewJob(jobId, kioskScope);
        const claimed = await this.prisma.photoJob.updateMany({
            where: { id: jobId, status: 'NEEDS_REVIEW' },
            data: { status: 'REJECTED' },
        });
        if (claimed.count === 0) {
            const fresh = await this.loadReviewJob(jobId, kioskScope);
            if (fresh.status === 'REJECTED') {
                return {
                    success: true, alreadyRejected: true, status: fresh.status,
                    refundRequired: fresh.order?.paymentStatus === 'COMPLETED',
                    job: this.reviewJobView(fresh),
                };
            }
            throw new common_1.ConflictException(`Photo job is ${fresh.status}; only NEEDS_REVIEW jobs can be rejected`);
        }
        if (reason) {
            this.logger.warn(`Photo job ${job.token} rejected by operator: ${reason}`);
        }
        let refundRequired = false;
        if (job.orderId) {
            const order = await this.prisma.order.findUnique({ where: { id: job.orderId } });
            refundRequired = order?.paymentStatus === 'COMPLETED';
            await this.prisma.order.update({
                where: { id: job.orderId }, data: { printStatus: 'FAILED' },
            }).catch(() => null);
        }
        const fresh = await this.loadReviewJob(jobId, kioskScope);
        return {
            success: true, alreadyRejected: false, status: fresh.status,
            refundRequired, job: this.reviewJobView(fresh),
        };
    }
    async dispatchApprovedPrint(job, order) {
        const relPath = job.sheetImagePath || job.processedImagePath;
        await this.prisma.order.update({
            where: { id: order.id },
            data: { filePath: relPath, printStatus: 'QUEUED' },
        }).catch(() => null);
        try {
            await this.prisma.printJob?.create({
                data: {
                    orderId: order.id, kioskId: order.kioskId, status: 'QUEUED',
                    payload: {
                        fileName: order.fileName, copyCount: order.copyCount,
                        paperSize: order.paperSize, source: 'operator_approve',
                        token: job.token,
                    },
                },
            });
        }
        catch { }
        const kiosk = await this.prisma.kiosk.findUnique({
            where: { deviceId: order.kioskId },
            include: { printers: { where: { isActive: true } } },
        }).catch(() => null);
        const printer = job.printerName
            ? { windowsName: job.printerName }
            : (0, shop_config_1.selectPrinterForRole)(kiosk?.printers, 'photo', true);
        const clean = String(relPath || '').replace(/\\/g, '/')
            .replace(/^.*\/uploads\//, '').replace(/^\.?\/?uploads\//, '');
        const dispatched = this.printGateway.sendPrintJob(order.kioskId, {
            orderId: order.id,
            orderNumber: order.orderNumber,
            fileUrl: this.storage && clean
                ? this.storage.getSignedUrl(clean, 6 * 3600, order.kioskId) : null,
            filePath: relPath,
            fileName: order.fileName,
            pageCount: order.pageCount,
            copyCount: order.copyCount || job.copyCount,
            isColor: true,
            isDuplex: false,
            orientation: order.orientation,
            paperSize: order.paperSize || '4R',
            fitMode: order.fitMode || 'fit',
            targetPrinter: printer?.windowsName || null,
            serviceType: 'PHOTO_STUDIO',
            token: job.token,
            totalAmount: order.totalAmount,
        });
        return { dispatched, queued: true };
    }
    async triggerProcessing(jobId) {
        const job = await this.findById(jobId);
        const kiosk = await this.resolveKiosk(job.kioskId);
        const fullOriginalPath = (0, path_util_1.toStorageAbsolutePath)(job.originalImagePath);
        await this.prisma.photoJob.update({
            where: { id: jobId },
            data: { status: 'PROCESSING' },
        });
        this.sendToShop(kiosk.deviceId, {
            jobId: job.id,
            token: job.token,
            orderId: job.orderId,
            imagePath: job.originalImagePath,
            absoluteImagePath: fullOriginalPath,
            settings: {
                bgColor: job.bgColor,
                bgRemoved: job.bgRemoved,
                suitType: job.suitType,
                brightness: job.brightness,
                contrast: job.contrast,
                saturation: job.saturation,
                sharpness: job.sharpness,
                smoothing: job.smoothing,
                layoutPreset: job.layoutPreset,
                govtPreset: job.govtPreset,
                ...(() => {
                    const derived = (0, studio_pricing_1.resolvePhotoOrderSettings)({
                        preset: job.govtPreset || undefined,
                        layoutPreset: job.layoutPreset,
                        sheetSize: job.order?.paperSize || undefined,
                    });
                    return {
                        preset: derived.preset,
                        photoType: derived.photoType,
                        backdropStyle: derived.backdropStyle,
                        paper: derived.paper,
                        photoCategory: derived.photoCategory,
                        sheetSize: derived.sheetSize,
                    };
                })(),
                copyCount: job.copyCount,
            },
        });
        return {
            success: true,
            message: 'AI প্রসেসিং শুরু হয়েছে',
            jobId: job.id,
            status: 'PROCESSING',
        };
    }
    async reprint(token, dto) {
        const job = await this.findByTokenRaw(token);
        if (['NEEDS_REVIEW', 'REJECTED', 'PROCESSING', 'FAILED'].includes(job.status)) {
            throw new common_1.ConflictException(`Photo job is ${job.status}; it cannot be reprinted`);
        }
        const kiosk = await this.resolveKiosk(dto.kioskId || job.kioskId);
        await (0, app_config_1.assertShopOrderAllowed)(this.prisma, kiosk.deviceId, 'reprint');
        const relativePrintPath = job.sheetImagePath || job.processedImagePath;
        if (!relativePrintPath) {
            throw new common_1.BadRequestException('প্রিন্ট করার কোনো ইমেজ ফাইল পাওয়া যায়নি');
        }
        const absolutePrintPath = (0, path_util_1.toStorageAbsolutePath)(relativePrintPath);
        if (!fs.existsSync(absolutePrintPath)) {
            throw new common_1.BadRequestException('প্রিন্ট ফাইল সার্ভারে আর পাওয়া যাচ্ছে না। পুনরায় প্রসেস করতে হবে।');
        }
        const copyCount = (0, studio_pricing_1.clampCopies)(dto.copyCount || job.copyCount || 1);
        const paperType = dto.paperType || job.paperType;
        const printerName = dto.printerName || job.printerName;
        const appConfig = await (0, app_config_1.loadAppConfigStrict)(this.prisma, kiosk.deviceId);
        const reprintAmount = (0, money_1.mulQty)((0, studio_pricing_1.studioUnitPrice)(appConfig.photo4RPrice, job.govtPreset || job.layoutPreset), copyCount);
        const updatedJob = await this.prisma.photoJob.update({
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
                fileUrl: null,
                fileName: `Reprint-${job.token}`,
                copyCount,
                isColor: true,
                paperSize: job.order?.paperSize || '4R',
                totalAmount: reprintAmount,
                paymentStatus: 'PENDING',
                printStatus: 'WAITING_FOR_PAYMENT',
            },
        });
        await this.prisma.reprintLog.create({
            data: {
                token: job.token,
                serviceType: 'PHOTO_STUDIO',
                jobId: job.id,
                kioskId: kiosk.deviceId,
                copyCount,
                amountPaid: 0,
                orderId: reprintOrder.id,
            },
        }).catch(() => null);
        return {
            success: true,
            message: `${job.token} সফলভাবে রিপ্রিন্ট অর্ডারে যুক্ত হয়েছে। অনুগ্রহ করে পেমেন্ট সম্পন্ন করুন।`,
            reprintCount: updatedJob.reprintCount,
            orderId: reprintOrder.id,
            requiresPayment: true,
            totalAmount: reprintAmount,
            job: updatedJob,
        };
    }
    async updateSettings(jobId, dto) {
        const job = await this.findById(jobId);
        if (['REJECTED', 'COMPLETED', 'FAILED'].includes(job.status)) {
            throw new common_1.ConflictException(`Photo job is ${job.status}; settings cannot be changed`);
        }
        if (job.order?.paymentStatus === 'COMPLETED') {
            throw new common_1.ConflictException('Order already paid; photo settings cannot be changed');
        }
        if (job.status === 'NEEDS_REVIEW') {
            throw new common_1.ConflictException('দোকানের কর্মী ছবিটি যাচাই করছেন; এখন বদলানো যাবে না');
        }
        if ((0, app_config_1.isSuitRequested)(dto.suitType)) {
            await (0, app_config_1.assertServiceEnabled)(this.prisma, 'suit', job.kioskId);
        }
        const settings = (0, studio_pricing_1.resolvePhotoOrderSettings)({
            ...dto,
            preset: dto.preset || job.govtPreset || undefined,
            layoutPreset: dto.layoutPreset || (dto.preset ? undefined : job.layoutPreset),
            sheetSize: dto.sheetSize || job.order?.paperSize || undefined,
        });
        const updatePayload = {};
        if (dto.bgColor !== undefined)
            updatePayload.bgColor = dto.bgColor;
        if (dto.layoutPreset !== undefined || dto.preset !== undefined)
            updatePayload.layoutPreset = settings.layoutPreset;
        if (dto.govtPreset !== undefined || dto.preset !== undefined)
            updatePayload.govtPreset = settings.govtPreset;
        if (dto.suitType !== undefined)
            updatePayload.suitType = dto.suitType;
        if (dto.brightness !== undefined)
            updatePayload.brightness = Number(dto.brightness);
        if (dto.contrast !== undefined)
            updatePayload.contrast = Number(dto.contrast);
        if (dto.saturation !== undefined)
            updatePayload.saturation = Number(dto.saturation);
        if (dto.sharpness !== undefined)
            updatePayload.sharpness = Number(dto.sharpness);
        if (dto.smoothing !== undefined)
            updatePayload.smoothing = Number(dto.smoothing);
        if (dto.copyCount !== undefined)
            updatePayload.copyCount = (0, studio_pricing_1.clampCopies)(dto.copyCount);
        if (dto.paperType !== undefined)
            updatePayload.paperType = dto.paperType;
        if (dto.printerName !== undefined)
            updatePayload.printerName = dto.printerName;
        if (job.bgRemoved === false && (dto.bgColor !== undefined ||
            dto.suitType !== undefined || dto.preset !== undefined)) {
            updatePayload.bgRemoved = true;
        }
        if (dto.triggerProcess !== false) {
            updatePayload.status = 'PROCESSING';
        }
        const presetChanged = updatePayload.layoutPreset !== undefined ||
            updatePayload.govtPreset !== undefined;
        if (presetChanged ||
            (updatePayload.copyCount !== undefined &&
                updatePayload.copyCount !== job.copyCount)) {
            const appConfig = await (0, app_config_1.loadAppConfigStrict)(this.prisma, job.kioskId);
            const unitPrice = (0, studio_pricing_1.studioUnitPrice)(appConfig.photo4RPrice, settings.preset || settings.govtPreset || settings.layoutPreset ||
                settings.photoCategory, settings.sheetSize);
            updatePayload.unitPrice = unitPrice;
            updatePayload.totalAmount = (0, money_1.mulQty)(unitPrice, updatePayload.copyCount ?? job.copyCount);
        }
        const updated = await this.prisma.photoJob.update({
            where: { id: jobId },
            data: updatePayload,
        });
        if (updatePayload.totalAmount !== undefined && job.orderId) {
            await this.prisma.order.update({
                where: { id: job.orderId },
                data: {
                    ...(updatePayload.copyCount !== undefined
                        ? { copyCount: updatePayload.copyCount } : {}),
                    totalAmount: updatePayload.totalAmount,
                },
            }).catch(() => null);
        }
        if (dto.triggerProcess !== false) {
            const kiosk = await this.resolveKiosk(updated.kioskId);
            const fullOriginalPath = (0, path_util_1.toStorageAbsolutePath)(updated.originalImagePath);
            this.sendToShop(kiosk.deviceId, {
                jobId: updated.id,
                token: updated.token,
                orderId: updated.orderId,
                imagePath: updated.originalImagePath,
                absoluteImagePath: fullOriginalPath,
                settings: {
                    bgColor: updated.bgColor,
                    bgRemoved: updated.bgRemoved,
                    suitType: updated.suitType,
                    brightness: updated.brightness,
                    contrast: updated.contrast,
                    saturation: updated.saturation,
                    sharpness: updated.sharpness,
                    smoothing: updated.smoothing,
                    layoutPreset: updated.layoutPreset,
                    govtPreset: updated.govtPreset,
                    preset: settings.preset,
                    photoType: settings.photoType,
                    backdropStyle: settings.backdropStyle,
                    paper: settings.paper,
                    photoCategory: settings.photoCategory,
                    customWidthMm: dto.customWidthMm ? Number(dto.customWidthMm) : undefined,
                    customHeightMm: dto.customHeightMm ? Number(dto.customHeightMm) : undefined,
                    sheetSize: settings.sheetSize,
                    copyCount: updated.copyCount,
                    autoCorrect: dto.autoCorrect !== false,
                },
            });
        }
        return {
            success: true,
            message: 'সেটিংস সফলভাবে আপডেট করা হয়েছে',
            job: updated,
        };
    }
    getAiVisionConfig() {
        const isProd = process.env.NODE_ENV === 'production';
        const rawUrl = (process.env.AI_VISION_URL || '').trim();
        const apiKey = (process.env.AI_VISION_API_KEY || '').trim();
        if (isProd && !rawUrl) {
            throw new common_1.ServiceUnavailableException('AI_VISION_URL is required in production');
        }
        if (isProd && !apiKey) {
            throw new common_1.ServiceUnavailableException('AI_VISION_API_KEY is required in production');
        }
        const baseUrl = (rawUrl || 'http://localhost:8000').replace(/\/+$/, '');
        return { baseUrl, apiKey };
    }
    buildAiHeaders() {
        const { apiKey } = this.getAiVisionConfig();
        return apiKey ? { 'X-API-Key': apiKey } : {};
    }
    async getAiVisionHealth() {
        const { baseUrl } = this.getAiVisionConfig();
        try {
            const res = await fetch(`${baseUrl}/health`, {
                headers: this.buildAiHeaders(),
                signal: AbortSignal.timeout(3000),
            });
            if (!res.ok) {
                throw new common_1.ServiceUnavailableException(`AI Vision health returned ${res.status}`);
            }
            return await res.json();
        }
        catch (err) {
            throw new common_1.ServiceUnavailableException(`AI Vision service unreachable (${baseUrl}): ${err?.message || err}`);
        }
    }
    toAiProxyError(status, body) {
        if (status === 400 || status === 413 || status === 415) {
            let detail;
            try {
                detail = JSON.parse(body)?.error;
            }
            catch {
                detail = undefined;
            }
            return new common_1.HttpException({
                statusCode: status,
                code: detail?.code || 'invalid_photo',
                message: detail?.message || 'The photo could not be processed',
            }, status);
        }
        if (status === 429 || status === 503 || status === 401 || status === 403) {
            return new common_1.ServiceUnavailableException('AI Vision service is busy or unavailable; please retry shortly');
        }
        if (status === 504) {
            return new common_1.HttpException('AI processing timed out; please retry', common_1.HttpStatus.GATEWAY_TIMEOUT);
        }
        return new common_1.HttpException('AI processing failed', common_1.HttpStatus.BAD_GATEWAY);
    }
    async processPortraitViaAi(file, params) {
        const res = await this.processPortraitViaAiDetailed(file, params);
        return res.buffer ?? Buffer.alloc(0);
    }
    async processPortraitViaAiDetailed(file, params) {
        if (!file) {
            throw new common_1.BadRequestException('ছবি আপলোড করা বাধ্যতামূলক');
        }
        const rawBuffer = file.buffer || (file.path ? fs.readFileSync(file.path) : null);
        if (!rawBuffer) {
            throw new common_1.BadRequestException('ছবির ডেটা পাওয়া যায়নি');
        }
        const kioskId = String(params?.kioskId || params?.deviceId || '').trim();
        if (kioskId) {
            await this.resolveKiosk(kioskId);
        }
        else if (process.env.REQUIRE_KIOSK_FOR_AI === 'true') {
            throw new common_1.BadRequestException('kioskId is required: scan the shop QR code and try again');
        }
        const normalized = await (0, image_upload_util_1.normalizeImageBuffer)(file, rawBuffer);
        const { baseUrl } = this.getAiVisionConfig();
        const form = new FormData();
        const blob = new Blob([new Uint8Array(normalized.buffer)], {
            type: normalized.mimetype,
        });
        form.append('file', blob, normalized.filename);
        const forwardFields = [
            'preset',
            'photo_type',
            'copies',
            'paper',
            'include_debug',
            'bg_color_hex',
            'backdrop_style',
            'suit_type',
            'target_width_px',
            'target_height_px',
            'auto_retouch',
            'brightness',
            'contrast',
            'warmth',
            'sharpness',
            'response_format',
        ];
        for (const key of forwardFields) {
            if (params && params[key] !== undefined && params[key] !== null) {
                if (key === 'include_debug' &&
                    process.env.ALLOW_AI_DEBUG !== 'true') {
                    continue;
                }
                form.append(key, String(params[key]).slice(0, 64));
            }
        }
        const wantJson = String(params?.response_format || 'binary').trim().toLowerCase() === 'json';
        const maxConcurrent = Math.max(1, parseInt(process.env.AI_PROXY_MAX_CONCURRENT || '', 10) || 4);
        if (this.aiProxyInFlight >= maxConcurrent) {
            throw new common_1.HttpException('AI processing is busy right now; please retry in a few seconds', common_1.HttpStatus.TOO_MANY_REQUESTS);
        }
        this.aiProxyInFlight++;
        try {
            const res = await fetch(`${baseUrl}/api/v1/process-portrait`, {
                method: 'POST',
                headers: this.buildAiHeaders(),
                body: form,
                signal: AbortSignal.timeout(240000),
            });
            if (!res.ok) {
                const text = await res.text().catch(() => res.statusText);
                this.logger.warn(`AI Vision returned ${res.status}: ${String(text).slice(0, 500)}`);
                throw this.toAiProxyError(res.status, text);
            }
            const forwardedHeaders = {};
            const headerNames = [
                'x-needs-review',
                'x-review-reasons',
                'x-removed-area-pct',
                'x-removed-max-blob-px',
                'x-matting-model',
                'x-inference-seconds',
                'x-face-count',
            ];
            if (res.headers && typeof res.headers.get === 'function') {
                for (const hn of headerNames) {
                    const val = res.headers.get(hn);
                    if (val)
                        forwardedHeaders[hn] = val;
                }
            }
            if (wantJson) {
                const json = await res.json();
                return {
                    json,
                    contentType: 'application/json',
                    headers: forwardedHeaders,
                };
            }
            const arrayBuf = await res.arrayBuffer();
            return {
                buffer: Buffer.from(arrayBuf),
                contentType: 'image/jpeg',
                headers: forwardedHeaders,
            };
        }
        catch (err) {
            if (err instanceof common_1.HttpException)
                throw err;
            this.logger.error(`AI Vision request to ${baseUrl} failed: ${err?.message || err}`);
            if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
                throw new common_1.HttpException('AI processing timed out; please retry', common_1.HttpStatus.GATEWAY_TIMEOUT);
            }
            throw new common_1.ServiceUnavailableException('AI Vision service unavailable');
        }
        finally {
            this.aiProxyInFlight--;
        }
    }
    async detectFace(file) {
        if (!file) {
            return { hasFace: false, error: 'No image provided' };
        }
        try {
            const rawBuffer = file.buffer || (file.path ? fs.readFileSync(file.path) : null);
            if (!rawBuffer)
                return { hasFace: false };
            const normalized = await (0, image_upload_util_1.normalizeImageBuffer)(file, rawBuffer);
            const buffer = normalized.buffer;
            const { baseUrl } = this.getAiVisionConfig();
            try {
                const form = new FormData();
                form.append('file', new Blob([new Uint8Array(buffer)], { type: normalized.mimetype }), normalized.filename);
                const aiRes = await fetch(`${baseUrl}/api/v1/detect-face`, {
                    method: 'POST',
                    headers: this.buildAiHeaders(),
                    body: form,
                    signal: AbortSignal.timeout(5000),
                });
                if (aiRes.ok) {
                    return await aiRes.json();
                }
            }
            catch {
            }
            const meta = await (0, sharp_1.default)(buffer).metadata();
            const w = meta.width || 1;
            const h = meta.height || 1;
            const ratio = w / h;
            const isPortrait = ratio >= 0.5 && ratio <= 1.25;
            return {
                hasFace: null,
                verified: false,
                width: w,
                height: h,
                aspectRatio: ratio,
                isPortrait,
                source: 'sharp_fallback',
            };
        }
        catch (e) {
            if (e instanceof common_1.HttpException)
                throw e;
            return { hasFace: false, error: e.message };
        }
    }
    async composePrintSheet(file, layoutJson, drawBorder = true) {
        if (!file) {
            throw new common_1.BadRequestException('ছবি আবশ্যক');
        }
        const rawPhotoBuffer = file.buffer || (file.path ? fs.readFileSync(file.path) : null);
        if (!rawPhotoBuffer) {
            throw new common_1.BadRequestException('ছবির বাফার পাওয়া যায়নি');
        }
        const { buffer: photoBuffer } = await (0, image_upload_util_1.normalizeImageBuffer)(file, rawPhotoBuffer);
        let layout;
        if (layoutJson) {
            try {
                layout = JSON.parse(layoutJson);
                const dims = [layout.paperWidthPx, layout.paperHeightPx,
                    layout.photoWidthPx, layout.photoHeightPx];
                if (dims.some((d) => !Number.isFinite(d) || d < 50 || d > 6000) ||
                    !Array.isArray(layout.slots) || layout.slots.length > 100 ||
                    layout.slots.some((sl) => ![sl?.x, sl?.y, sl?.width, sl?.height]
                        .every((n) => Number.isFinite(n) && n >= 0 && n <= 6000))) {
                    throw new common_1.BadRequestException('Invalid sheet layout');
                }
            }
            catch {
                throw new common_1.BadRequestException('Invalid sheet layout');
            }
        }
        else {
            layout = (0, layoutEngine_1.computeSheetLayout)({
                paperWidthPx: 1200,
                paperHeightPx: 1800,
                photoWidthPx: 450,
                photoHeightPx: 570,
            });
        }
        const output = await (0, sheetGenerator_1.generatePrintSheet)({
            processedPhotoBuffer: photoBuffer,
            layout,
            drawBorder,
            borderHex: '#333333',
            borderWidthPx: 2,
            cornerMarks: true,
        });
        const now = new Date();
        const dateDir = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
        const targetDir = path.resolve(process.cwd(), 'uploads', 'photos', 'sheets', dateDir);
        const baseName = `sheet_${Date.now()}_${Math.round(Math.random() * 1e6)}`;
        const { sheetPath, pdfPath } = await (0, sheetGenerator_1.saveSheetAndPdf)(output, targetDir, baseName);
        return {
            success: true,
            sheetUrl: (0, path_util_1.toStorageRelativePath)(sheetPath),
            pdfUrl: (0, path_util_1.toStorageRelativePath)(pdfPath),
            widthPx: output.widthPx,
            heightPx: output.heightPx,
            dpi: 300,
        };
    }
};
exports.PhotoStudioService = PhotoStudioService;
exports.PhotoStudioService = PhotoStudioService = PhotoStudioService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(3, (0, common_2.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        print_gateway_1.PrintGateway,
        customer_service_1.CustomerService,
        storage_service_1.StorageService])
], PhotoStudioService);
//# sourceMappingURL=photo-studio.service.js.map