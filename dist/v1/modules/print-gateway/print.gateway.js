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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var PrintGateway_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrintGateway = void 0;
const websockets_1 = require("@nestjs/websockets");
const socket_io_1 = require("socket.io");
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const kiosk_auth_guard_1 = require("../../shared/guards/kiosk-auth.guard");
const storage_service_1 = require("../../shared/storage/storage.service");
const design_pricing_1 = require("../design-studio/design-pricing");
const phone_util_1 = require("../../common/utils/phone.util");
let PrintGateway = PrintGateway_1 = class PrintGateway {
    prisma;
    storage;
    server;
    logger = new common_1.Logger(PrintGateway_1.name);
    kioskSockets = new Map();
    pendingAcks = new Map();
    constructor(prisma, storage) {
        this.prisma = prisma;
        this.storage = storage;
    }
    async handleConnection(client) {
        const token = client.handshake.auth?.token ||
            client.handshake.headers?.['x-kiosk-token'];
        const deviceId = client.handshake.auth?.deviceId ||
            client.handshake.query?.deviceId;
        const reject = (reason) => {
            this.logger.warn(`Kiosk WS rejected (${reason}): ${client.id}`);
            client.emit('auth_error', { success: false, error: reason });
            client.disconnect(true);
        };
        if (!deviceId)
            return reject('deviceId is required');
        if (!token)
            return reject('kiosk token is required');
        const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId: String(deviceId) } });
        if (!kiosk)
            return reject('unknown kiosk');
        if (!kiosk.apiSecret)
            return reject('kiosk secret not provisioned; admin must rotate/provision it');
        if (!(0, kiosk_auth_guard_1.timingSafeEqualStr)(String(token), kiosk.apiSecret))
            return reject('invalid kiosk token');
        client.data.deviceId = String(deviceId);
        this.logger.log(`Kiosk connected: ${client.id} (device: ${deviceId})`);
    }
    safeRelPath(raw, exts) {
        const clean = String(raw || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!clean || clean.includes('..') || clean.includes('\0'))
            return null;
        const rel = clean.startsWith('uploads/') ? clean : `uploads/${clean}`;
        return exts.some((e) => rel.toLowerCase().endsWith(e)) ? rel : null;
    }
    async ownedJob(model, jobId, client) {
        if (!jobId || !client?.data?.deviceId)
            return null;
        const job = await this.prisma[model]
            ?.findUnique({ where: { id: jobId } }).catch(() => null);
        return job && job.kioskId === client.data.deviceId ? job : null;
    }
    async dispatchIfPaid(job, relPath, serviceType) {
        if (!job?.orderId)
            return;
        const order = await this.prisma.order.findUnique({
            where: { id: job.orderId }
        }).catch(() => null);
        if (!order || order.paymentStatus !== 'COMPLETED')
            return;
        if (['PRINTING', 'COMPLETED'].includes(order.printStatus))
            return;
        await this.prisma.order.update({ where: { id: order.id },
            data: { filePath: relPath, printStatus: 'QUEUED' } }).catch(() => null);
        const clean = relPath.replace(/^uploads\//, '');
        this.sendPrintJob(order.kioskId, {
            orderId: order.id, orderNumber: order.orderNumber,
            fileUrl: this.storage ? this.storage.getSignedUrl(clean, 6 * 3600) : null,
            filePath: relPath, fileName: order.fileName,
            pageCount: job.pageCount ?? order.pageCount,
            copyCount: serviceType === 'DESIGN_STUDIO'
                ? (0, design_pricing_1.designSheets)(job.serviceType, order.copyCount) : order.copyCount,
            isColor: order.isColor, paperSize: job.paperSize || order.paperSize || 'A4',
            serviceType, token: job.token, totalAmount: order.totalAmount,
        });
    }
    handleDisconnect(client) {
        for (const [deviceId, socketId] of this.kioskSockets.entries()) {
            if (socketId === client.id) {
                this.kioskSockets.delete(deviceId);
                this.logger.log(`Kiosk OFFLINE: ${deviceId}`);
                break;
            }
        }
    }
    async handleRegister(data, client) {
        const { deviceId, name, printers } = data;
        if (!client.data.deviceId || client.data.deviceId !== deviceId) {
            client.emit('kiosk:registered', { success: false, error: 'deviceId does not match authenticated kiosk' });
            client.disconnect(true);
            return;
        }
        this.kioskSockets.set(deviceId, client.id);
        client.join(deviceId);
        try {
            const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim();
            const scanUrl = `${frontendUrl.replace(/\/$/, '')}/upload?deviceId=${encodeURIComponent(deviceId)}`;
            const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(scanUrl)}`;
            this.logger.log(`Generated QR for Kiosk ${deviceId}: ${scanUrl}`);
            const kiosk = await this.prisma.kiosk.upsert({
                where: { deviceId },
                update: {
                    lastHeartbeat: new Date(),
                    status: 'ONLINE',
                    qrCodeUrl
                },
                create: {
                    deviceId,
                    name: name || `Kiosk ${deviceId}`,
                    status: 'ONLINE',
                    qrCodeUrl,
                    paperLevel: 100,
                    inkLevel: 100,
                },
            });
            const printerList = (Array.isArray(printers) ? printers : [])
                .filter((p) => p && typeof p.windowsName === 'string' && p.windowsName.trim())
                .slice(0, 50);
            if (printerList.length > 0) {
                await this.prisma.printer.updateMany({
                    where: { kioskId: kiosk.id,
                        windowsName: { notIn: printerList.map((p) => p.windowsName) } },
                    data: { isActive: false },
                }).catch(() => null);
                for (const p of printerList) {
                    await this.prisma.printer.upsert({
                        where: {
                            kioskId_windowsName: {
                                kioskId: kiosk.id,
                                windowsName: p.windowsName,
                            },
                        },
                        update: {
                            supportsColor: !!p.supportsColor,
                            supportsBW: !!p.supportsBW,
                            isActive: true,
                            driverName: p.driverName || null,
                            portName: p.portName || null,
                            isNetwork: !!p.isNetwork,
                        },
                        create: {
                            windowsName: p.windowsName,
                            displayName: p.displayName || p.windowsName,
                            supportsColor: !!p.supportsColor,
                            supportsBW: !!p.supportsBW,
                            isActive: true,
                            driverName: p.driverName || null,
                            portName: p.portName || null,
                            isNetwork: !!p.isNetwork,
                            kiosk: { connect: { id: kiosk.id } },
                        },
                    });
                }
            }
            this.logger.log(`Kiosk Sync: ${deviceId} | ${printerList.length} Printers`);
            client.emit('kiosk:registered', {
                success: true,
                kioskId: kiosk.id,
                message: 'Kiosk and printers synchronized successfully',
            });
        }
        catch (error) {
            this.logger.error(`Registration failed: ${error.message}`);
            client.emit('kiosk:registered', { success: false, error: error.message });
        }
    }
    async handlePrintStatus(data, client) {
        const allowed = ['QUEUED', 'PRINTING', 'COMPLETED', 'FAILED'];
        if (!allowed.includes(String(data?.status)))
            return;
        const order = await this.prisma.order.findUnique({
            where: { id: data.orderId }, select: { kioskId: true, paymentStatus: true, printStatus: true }
        }).catch(() => null);
        if (!order || order.kioskId !== client?.data?.deviceId) {
            this.logger.warn(`print:status rejected for order ${data?.orderId}`);
            return;
        }
        if (order.paymentStatus !== 'COMPLETED' &&
            ['PRINTING', 'COMPLETED'].includes(String(data.status)))
            return;
        if (order.printStatus === 'COMPLETED' && data.status !== 'COMPLETED')
            return;
        try {
            await this.prisma.order.update({
                where: { id: data.orderId },
                data: { printStatus: data.status },
            });
            if (data.status === 'COMPLETED') {
                await this.prisma.printJob?.updateMany({
                    where: { orderId: data.orderId, status: { in: ['QUEUED', 'SENT', 'ACKED'] } },
                    data: { status: 'PRINTED', printedAt: new Date() },
                }).catch(() => null);
            }
            this.server.to(client.data.deviceId)
                .emit(`order:${data.orderId}:status`, { status: data.status });
        }
        catch (error) {
            this.logger.error(`Failed to update order status: ${error.message}`);
        }
    }
    async handlePhotoJobProcessed(data, client) {
        const existing = await this.ownedJob('photoJob', data?.jobId, client);
        if (!existing) {
            this.logger.warn(`photo_job_processed rejected: ${data?.jobId}`);
            return;
        }
        if (['REJECTED', 'COMPLETED'].includes(existing.status))
            return;
        const needsReview = data.needsReview === true || data.status === 'NEEDS_REVIEW';
        const reviewReasons = Array.isArray(data.reviewReasons)
            ? data.reviewReasons.filter((r) => typeof r === 'string').slice(0, 20)
            : [];
        const status = needsReview ? 'NEEDS_REVIEW' : 'READY';
        this.logger.log(`Photo job processed: ${data.jobId} (${data.token || ''}) status=${status}` +
            (needsReview ? ` reasons=${reviewReasons.join(',')}` : ''));
        try {
            const updateData = { status };
            const exts = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
            const processed = this.safeRelPath(data.processedImagePath, exts);
            const sheet = this.safeRelPath(data.sheetImagePath, exts);
            const thumb = this.safeRelPath(data.thumbnailPath, exts);
            if (processed)
                updateData.processedImagePath = processed;
            if (sheet)
                updateData.sheetImagePath = sheet;
            if (thumb)
                updateData.thumbnailPath = thumb;
            const job = await this.prisma.photoJob.update({
                where: { id: data.jobId },
                data: updateData,
            });
            const payload = { status, needsReview, reviewReasons, job };
            this.server.to(client.data.deviceId).emit(`photo_job:${data.jobId}:status`, payload);
            if (data.token) {
                this.server.to(client.data.deviceId).emit(`photo_job:token:${data.token}:status`, payload);
            }
        }
        catch (error) {
            this.logger.error(`Error updating photo_job_processed: ${error.message}`);
        }
    }
    async handlePhotoJobFailed(data, client) {
        const existingFailed = await this.ownedJob('photoJob', data?.jobId, client);
        if (!existingFailed || ['REJECTED', 'COMPLETED'].includes(existingFailed.status)) {
            this.logger.warn(`photo_job_failed rejected: ${data?.jobId}`);
            return;
        }
        this.logger.error(`Photo job failed: ${data.jobId} - ${data.error}`);
        try {
            const job = await this.prisma.photoJob.update({
                where: { id: data.jobId },
                data: { status: 'FAILED' },
            });
            this.server.to(client.data.deviceId).emit(`photo_job:${data.jobId}:status`, { status: 'FAILED', error: data.error, job });
            if (data.token) {
                this.server.to(client.data.deviceId).emit(`photo_job:token:${data.token}:status`, { status: 'FAILED', error: data.error, job });
            }
        }
        catch (error) {
            this.logger.error(`Error updating photo_job_failed: ${error.message}`);
        }
    }
    async handleDesignRendered(data, client) {
        const existing = await this.ownedJob('designJob', data?.jobId, client);
        if (!existing || existing.status === 'COMPLETED') {
            this.logger.warn(`design_rendered rejected: ${data?.jobId}`);
            return;
        }
        try {
            const updateData = { status: 'READY' };
            const printPath = this.safeRelPath(data.printFilePath, ['.pdf']);
            const previewPath = this.safeRelPath(data.previewImagePath, ['.jpg', '.jpeg', '.png']);
            if (printPath)
                updateData.printFilePath = printPath;
            if (previewPath)
                updateData.previewImagePath = previewPath;
            const job = await this.prisma.designJob.update({
                where: { id: data.jobId },
                data: updateData,
            });
            if (updateData.printFilePath) {
                await this.dispatchIfPaid(job, updateData.printFilePath, 'DESIGN_STUDIO');
            }
            this.server.to(client.data.deviceId).emit(`design_job:${data.jobId}:status`, { status: 'READY', job });
            if (data.token) {
                this.server.to(client.data.deviceId).emit(`design_job:token:${data.token}:status`, { status: 'READY', job });
            }
        }
        catch (error) {
            this.logger.error(`Error updating design_rendered: ${error.message}`);
        }
    }
    async handleDesignRenderFailed(data, client) {
        const existingFailed = await this.ownedJob('designJob', data?.jobId, client);
        if (!existingFailed || existingFailed.status === 'COMPLETED')
            return;
        this.logger.error(`Design render failed: ${data.jobId} - ${data.error}`);
        try {
            const job = await this.prisma.designJob.update({
                where: { id: data.jobId },
                data: { status: 'FAILED' },
            });
            this.server.to(client.data.deviceId).emit(`design_job:${data.jobId}:status`, { status: 'FAILED', error: data.error, job });
            if (data.token) {
                this.server.to(client.data.deviceId).emit(`design_job:token:${data.token}:status`, { status: 'FAILED', error: data.error, job });
            }
        }
        catch (error) {
            this.logger.error(`Error updating design_render_failed: ${error.message}`);
        }
    }
    async handleDocumentRendered(data, client) {
        const existing = await this.ownedJob('documentJob', data?.jobId, client);
        if (!existing || existing.status === 'COMPLETED') {
            this.logger.warn(`document_rendered rejected: ${data?.jobId}`);
            return;
        }
        try {
            const updateData = { status: 'READY' };
            const outPath = this.safeRelPath(data.outputFilePath, ['.pdf']);
            if (outPath)
                updateData.outputFilePath = outPath;
            const pages = Math.floor(Number(data.pageCount));
            if (Number.isFinite(pages) && pages >= 1 && pages <= 500) {
                updateData.pageCount = pages;
            }
            const job = await this.prisma.documentJob.update({
                where: { id: data.jobId },
                data: updateData,
            });
            if (updateData.outputFilePath) {
                await this.dispatchIfPaid(job, updateData.outputFilePath, 'DOCUMENT_SERVICE');
            }
            this.server.to(client.data.deviceId).emit(`document_job:${data.jobId}:status`, { status: 'READY', job });
            if (data.token) {
                this.server.to(client.data.deviceId).emit(`document_job:token:${data.token}:status`, { status: 'READY', job });
            }
        }
        catch (error) {
            this.logger.error(`Error updating document_rendered: ${error.message}`);
        }
    }
    async handleDocumentRenderFailed(data, client) {
        const existingFailed = await this.ownedJob('documentJob', data?.jobId, client);
        if (!existingFailed || existingFailed.status === 'COMPLETED')
            return;
        this.logger.error(`Document render failed: ${data.jobId} - ${data.error}`);
        try {
            const job = await this.prisma.documentJob.update({
                where: { id: data.jobId },
                data: { status: 'FAILED' },
            });
            this.server.to(client.data.deviceId).emit(`document_job:${data.jobId}:status`, { status: 'FAILED', error: data.error, job });
            if (data.token) {
                this.server.to(client.data.deviceId).emit(`document_job:token:${data.token}:status`, { status: 'FAILED', error: data.error, job });
            }
        }
        catch (error) {
            this.logger.error(`Error updating document_render_failed: ${error.message}`);
        }
    }
    async handlePrintCompleted(data, client) {
        const deviceId = client?.data?.deviceId;
        if (!deviceId || !data)
            return;
        try {
            const modelByPrefix = {
                PH: 'photoJob', DS: 'designJob', DC: 'documentJob',
            };
            const modelByService = {
                PHOTO_STUDIO: 'photoJob', DESIGN_STUDIO: 'designJob',
                DOCUMENT_SERVICE: 'documentJob',
            };
            const completeJob = async (model, where) => {
                const job = await this.prisma[model]
                    ?.findUnique({ where }).catch(() => null);
                if (!job || job.kioskId !== deviceId)
                    return;
                if (model === 'photoJob' && job.status === 'REJECTED')
                    return;
                await this.prisma[model].update({
                    where: { id: job.id }, data: { status: 'COMPLETED' },
                }).catch(() => null);
            };
            if (data.token) {
                const model = modelByPrefix[String(data.token).slice(0, 2).toUpperCase()];
                if (model)
                    await completeJob(model, { token: String(data.token).toUpperCase() });
            }
            if (data.jobId && data.serviceType && modelByService[data.serviceType]) {
                await completeJob(modelByService[data.serviceType], { id: data.jobId });
            }
            if (data.orderId) {
                const order = await this.prisma.order.findUnique({
                    where: { id: data.orderId },
                    select: { kioskId: true, paymentStatus: true },
                }).catch(() => null);
                if (order && order.kioskId === deviceId &&
                    order.paymentStatus === 'COMPLETED') {
                    await this.prisma.order.update({
                        where: { id: data.orderId },
                        data: { printStatus: 'COMPLETED' },
                    }).catch(() => null);
                    await this.prisma.printJob?.updateMany({
                        where: { orderId: data.orderId,
                            status: { in: ['QUEUED', 'SENT', 'ACKED'] } },
                        data: { status: 'PRINTED', printedAt: new Date() },
                    }).catch(() => null);
                }
            }
            this.server.to(deviceId).emit('print:job_completed', data);
        }
        catch (error) {
            this.logger.error(`Error handling print_completed: ${error.message}`);
        }
    }
    async handleSyncJob(data, client) {
        this.logger.log(`📥 Received sync_job from kiosk: [${data?.token}] (${data?.type})`);
        try {
            const knownType = ['photo', 'design', 'document'].includes(String(data?.type)) ||
                /^(PH|DS|DC)-/.test(String(data?.token || ''));
            if (!data?.token || typeof data.token !== 'string' || !knownType) {
                client.emit('sync_job_ack', { token: data?.token, id: data?.id,
                    success: false, error: 'unknown sync_job type or missing token' });
                return;
            }
            let customerId = undefined;
            if (data.customer_phone) {
                let phone;
                try {
                    phone = (0, phone_util_1.normalizeBdPhoneNumber)(String(data.customer_phone));
                }
                catch {
                    phone = '';
                }
                if (phone) {
                    const customer = await this.prisma.customer.upsert({
                        where: { phone },
                        update: {
                            name: data.customer_name || undefined,
                            lastVisitAt: new Date(),
                        },
                        create: {
                            phone,
                            name: data.customer_name || null,
                            lastVisitAt: new Date(),
                        },
                    });
                    customerId = customer.id;
                }
            }
            const jobData = data.data || {};
            const filePaths = data.file_paths || {};
            const kioskDeviceId = client.data.deviceId;
            if (!kioskDeviceId) {
                client.emit('sync_job_ack', { token: data.token, id: data.id,
                    success: false, error: 'unauthenticated kiosk' });
                return;
            }
            const imgExts = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
            for (const k of Object.keys(filePaths)) {
                const safe = this.safeRelPath(filePaths[k], imgExts);
                if (safe)
                    filePaths[k] = safe;
                else
                    delete filePaths[k];
            }
            const clampInt = (v, d, max) => Math.min(max, Math.max(1, Math.floor(Number(v)) || d));
            const clampMoney = (v, d) => {
                const n = Number(v);
                return Number.isFinite(n) && n >= 0 ? Math.min(n, 1000000) : d;
            };
            jobData.copyCount = clampInt(jobData.copyCount, 1, 10000);
            jobData.pageCount = clampInt(jobData.pageCount, 1, 500);
            if (jobData.unitPrice !== undefined)
                jobData.unitPrice = clampMoney(jobData.unitPrice, 20);
            if (jobData.totalAmount !== undefined)
                jobData.totalAmount = clampMoney(jobData.totalAmount, 20);
            if (!['GLOSSY', 'MATTE', 'PLAIN'].includes(jobData.paperType))
                jobData.paperType = 'GLOSSY';
            const DESIGN_SERVICES = ['VISITING_CARD', 'ID_CARD_STUDENT', 'ID_CARD_OFFICE', 'BANNER', 'POSTER', 'LEAFLET', 'WEDDING_CARD', 'MILAD_CARD', 'CASH_MEMO', 'INVOICE'];
            if (!DESIGN_SERVICES.includes(jobData.serviceType))
                jobData.serviceType = 'VISITING_CARD';
            const DOC_TYPES = ['CV_RESUME', 'BIODATA', 'LEGAL_DEED', 'AFFIDAVIT', 'GENERAL_TYPING', 'GOVT_FORM'];
            if (!DOC_TYPES.includes(jobData.docType))
                jobData.docType = 'CV_RESUME';
            const createdAt = data.created_at && !isNaN(Date.parse(data.created_at))
                ? new Date(data.created_at) : new Date();
            const syncModel = (data.type === 'photo' || data.token.startsWith('PH-')) ? 'photoJob'
                : (data.type === 'design' || data.token.startsWith('DS-')) ? 'designJob' : 'documentJob';
            const existingSync = await this.prisma[syncModel]
                ?.findUnique({ where: { token: data.token }, select: { kioskId: true } })
                .catch(() => null);
            if (existingSync && existingSync.kioskId !== kioskDeviceId) {
                client.emit('sync_job_ack', { token: data.token, id: data.id,
                    success: false, error: 'token belongs to another kiosk' });
                return;
            }
            const isPhotoSync = data.type === 'photo' || data.token?.startsWith('PH-');
            const syncStatus = ['READY', 'COMPLETED', 'FAILED', 'PRINTING',
                ...(isPhotoSync ? ['NEEDS_REVIEW'] : [])]
                .includes(String(data.status)) ? data.status : 'COMPLETED';
            await this.prisma.kiosk.upsert({
                where: { deviceId: kioskDeviceId },
                update: { lastHeartbeat: new Date() },
                create: {
                    deviceId: kioskDeviceId,
                    name: `Kiosk ${kioskDeviceId}`,
                    status: 'ONLINE',
                },
            });
            if (data.type === 'photo' || data.token?.startsWith('PH-')) {
                const existingPhoto = await this.prisma.photoJob.findUnique({
                    where: { token: data.token }, select: { status: true },
                }).catch(() => null);
                const gated = ['NEEDS_REVIEW', 'REJECTED']
                    .includes(String(existingPhoto?.status));
                await this.prisma.photoJob.upsert({
                    where: { token: data.token },
                    update: {
                        status: (gated ? existingPhoto.status : syncStatus),
                        processedImagePath: filePaths.processed || filePaths.processedImagePath || undefined,
                        sheetImagePath: filePaths.sheet || filePaths.sheetImagePath || undefined,
                        thumbnailPath: filePaths.thumb || filePaths.thumbnailPath || undefined,
                    },
                    create: {
                        token: data.token,
                        kioskId: kioskDeviceId,
                        customerId,
                        originalImagePath: filePaths.original || filePaths.originalImagePath || 'photos/originals/offline_uploaded.jpg',
                        processedImagePath: filePaths.processed || filePaths.processedImagePath || null,
                        sheetImagePath: filePaths.sheet || filePaths.sheetImagePath || null,
                        thumbnailPath: filePaths.thumb || filePaths.thumbnailPath || null,
                        layoutPreset: jobData.layoutPreset || '4_passport',
                        paperType: jobData.paperType || 'GLOSSY',
                        copyCount: jobData.copyCount || 1,
                        unitPrice: jobData.unitPrice || 20,
                        totalAmount: jobData.totalAmount || 20,
                        status: syncStatus,
                        createdAt,
                    },
                });
            }
            else if (data.type === 'design' || data.token?.startsWith('DS-')) {
                await this.prisma.designJob.upsert({
                    where: { token: data.token },
                    update: {
                        status: syncStatus,
                        printFilePath: filePaths.print || filePaths.printFilePath || undefined,
                        previewImagePath: filePaths.preview || filePaths.previewImagePath || undefined,
                    },
                    create: {
                        token: data.token,
                        kioskId: kioskDeviceId,
                        customerId,
                        templateId: jobData.templateId || 'offline-template',
                        templateName: jobData.templateName || 'Offline Graphic Design',
                        serviceType: jobData.serviceType || 'VISITING_CARD',
                        designData: jobData.designData || {},
                        printFilePath: filePaths.print || filePaths.printFilePath || null,
                        previewImagePath: filePaths.preview || filePaths.previewImagePath || null,
                        paperSize: jobData.paperSize || 'A4',
                        copyCount: jobData.copyCount || 1,
                        unitPrice: jobData.unitPrice || 50,
                        totalAmount: jobData.totalAmount || 50,
                        status: syncStatus,
                        createdAt,
                    },
                });
            }
            else if (data.type === 'document' || data.token?.startsWith('DC-')) {
                await this.prisma.documentJob.upsert({
                    where: { token: data.token },
                    update: {
                        status: syncStatus,
                        outputFilePath: filePaths.output || filePaths.outputFilePath || undefined,
                    },
                    create: {
                        token: data.token,
                        kioskId: kioskDeviceId,
                        customerId,
                        docType: jobData.docType || 'CV_RESUME',
                        docData: jobData.docData || {},
                        outputFilePath: filePaths.output || filePaths.outputFilePath || null,
                        pageCount: jobData.pageCount || 1,
                        copyCount: jobData.copyCount || 1,
                        totalAmount: jobData.totalAmount || 10,
                        status: syncStatus,
                        createdAt,
                    },
                });
            }
            client.emit('sync_job_ack', {
                token: data.token,
                id: data.id,
                success: true,
            });
            this.logger.log(`✅ sync_job processed and ACK emitted: [${data.token}]`);
        }
        catch (err) {
            this.logger.error(`❌ Failed processing sync_job [${data.token}]: ${err.message}`);
            client.emit('sync_job_ack', {
                token: data.token,
                id: data.id,
                success: false,
                error: err.message,
            });
        }
    }
    emitToKiosk(deviceId, event, payload) {
        const online = this.kioskSockets.has(deviceId);
        this.server.to(deviceId).emit(event, payload);
        this.logger.log(`Emitted [${event}] to Kiosk: ${deviceId} (online=${online})`);
        return online;
    }
    async handlePrintAck(data, client) {
        const pending = this.pendingAcks.get(data?.orderId);
        if (pending && pending.deviceId === client.data.deviceId) {
            if (pending.timer)
                clearTimeout(pending.timer);
            this.pendingAcks.delete(data.orderId);
            await this.prisma.order.updateMany({
                where: { id: data.orderId, printStatus: 'QUEUED' },
                data: { printStatus: 'PRINTING' },
            }).catch(() => null);
            await this.prisma.printJob?.updateMany({
                where: { orderId: data.orderId, status: { in: ['QUEUED', 'SENT'] } },
                data: { status: 'ACKED', ackAt: new Date() },
            }).catch(() => null);
            this.logger.log(`Print job ACK: ${data.orderId}`);
        }
        return { success: true };
    }
    sendPrintJob(deviceId, orderData) {
        const socketId = this.kioskSockets.get(deviceId);
        if (!socketId) {
            this.logger.warn(`Kiosk NOT connected: ${deviceId} (order stays QUEUED for pending poll)`);
            return false;
        }
        const payload = { ...orderData, jobId: orderData.orderId, ackRequired: true, attempt: 1 };
        this.prisma.printJob?.updateMany({
            where: { orderId: orderData.orderId, status: 'QUEUED' },
            data: { status: 'SENT', attempts: { increment: 1 },
                nextRetryAt: new Date(Date.now() + 30000) },
        }).catch(() => null);
        this.server.to(socketId).emit('print:new-job', payload);
        this.logger.log(`Print job sent to Kiosk: ${deviceId} | Order: ${orderData.orderId}`);
        if (orderData.orderId) {
            const previous = this.pendingAcks.get(orderData.orderId);
            if (previous?.timer)
                clearTimeout(previous.timer);
            const entry = { deviceId, payload, attempts: 1, timer: undefined };
            const schedule = () => {
                entry.timer = setTimeout(() => {
                    if (!this.pendingAcks.has(orderData.orderId))
                        return;
                    if (entry.attempts >= 3) {
                        this.logger.warn(`Print job ${orderData.orderId}: no ACK after 3 attempts, stays QUEUED`);
                        this.pendingAcks.delete(orderData.orderId);
                        return;
                    }
                    entry.attempts += 1;
                    const sid = this.kioskSockets.get(deviceId);
                    if (sid)
                        this.server.to(sid).emit('print:new-job', { ...payload, attempt: entry.attempts });
                    schedule();
                }, 30000);
                entry.timer.unref?.();
            };
            this.pendingAcks.set(orderData.orderId, entry);
            schedule();
        }
        return true;
    }
    isKioskOnline(deviceId) {
        return this.kioskSockets.has(deviceId);
    }
    getOnlineKiosks() {
        return Array.from(this.kioskSockets.keys());
    }
};
exports.PrintGateway = PrintGateway;
__decorate([
    (0, websockets_1.WebSocketServer)(),
    __metadata("design:type", socket_io_1.Server)
], PrintGateway.prototype, "server", void 0);
__decorate([
    (0, websockets_1.SubscribeMessage)('kiosk:register'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handleRegister", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('print:status'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handlePrintStatus", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('photo_job_processed'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handlePhotoJobProcessed", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('photo_job_failed'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handlePhotoJobFailed", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('design_rendered'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handleDesignRendered", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('design_render_failed'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handleDesignRenderFailed", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('document_rendered'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handleDocumentRendered", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('document_render_failed'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handleDocumentRenderFailed", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('print_completed'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handlePrintCompleted", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('sync_job'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handleSyncJob", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('print:ack'),
    __param(0, (0, websockets_1.MessageBody)()),
    __param(1, (0, websockets_1.ConnectedSocket)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, socket_io_1.Socket]),
    __metadata("design:returntype", Promise)
], PrintGateway.prototype, "handlePrintAck", null);
exports.PrintGateway = PrintGateway = PrintGateway_1 = __decorate([
    (0, common_1.Injectable)(),
    (0, websockets_1.WebSocketGateway)({
        cors: {
            origin: (process.env.ALLOWED_ORIGINS ||
                `${process.env.FRONTEND_URL || ' http://localhost:3000'},http://localhost:3000,http://127.0.0.1:3000`)
                .split(',')
                .map((o) => o.trim())
                .filter(Boolean),
            credentials: true,
        },
        namespace: '/kiosk',
    }),
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService])
], PrintGateway);
//# sourceMappingURL=print.gateway.js.map