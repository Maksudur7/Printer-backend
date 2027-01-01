import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { PrintGateway } from '../print-gateway/print.gateway';
import { CustomerService } from '../customer/customer.service';
import { generateUniqueToken, normalizeServiceToken } from '../../common/utils/token.util';
import {
  toStorageRelativePath,
  toStorageAbsolutePath,
} from '../../common/utils/path.util';
import { CreatePhotoJobDto } from './dto/create-photo-job.dto';
import { ReprintPhotoJobDto } from './dto/reprint-photo-job.dto';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import * as path from 'path';
import * as fs from 'fs';
import sharp from 'sharp';
import { generatePrintSheet, saveSheetAndPdf } from './sheetGenerator';
import { computeSheetLayout, LayoutPlan } from './layoutEngine';
import { studioUnitPrice, clampCopies, resolvePhotoOrderSettings } from './studio-pricing';
import { mulQty } from '../../common/money';
import { StorageService } from '../../shared/storage/storage.service';
import {
  convertHeicFileInPlace,
  normalizeImageBuffer,
  sniffImageFormat,
} from '../../common/utils/image-upload.util';
import { Optional } from '@nestjs/common';
import {
  assertServiceEnabled,
  assertShopOrderAllowed,
  isSuitRequested,
  loadAppConfigStrict,
} from '../config/app-config';
import { selectPrinterForRole } from '../config/shop-config';

/** A paid photo still unfinished after this long is shown to staff. */
const STALLED_PHOTO_MINUTES = 10;

@Injectable()
export class PhotoStudioService {
  private readonly logger = new Logger(PhotoStudioService.name);
  // In-flight public AI-proxy calls. The endpoint is anonymous by
  // product design (customer preview before payment), so abuse is
  // bounded by per-IP throttling (controller) PLUS this hard
  // concurrency cap: excess calls get 429 immediately instead of
  // queueing unbounded GPU work. Tune with AI_PROXY_MAX_CONCURRENT.
  private aiProxyInFlight = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly printGateway: PrintGateway,
    private readonly customerService: CustomerService,
    @Optional() private readonly storage?: StorageService,
  ) { }

  /**
   * Helper to resolve kiosk entity and deviceId
   */
  private async resolveKiosk(kioskIdInput: string) {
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
      throw new BadRequestException(
        `সিস্টেমে কিওস্ক (${rawId}) নিবন্ধিত পাওয়া যায়নি`,
      );
    }
    return kiosk;
  }

  /**
   * ১. নতুন Photo Job তৈরি ও কাস্টমার ও অর্ডারের সাথে লিংক
   */
  async createPhotoJob(dto: CreatePhotoJobDto, file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('ছবি আপলোড করা বাধ্যতামূলক');
    }
    // Admin switches: photo off rejects the order; suit off (default)
    // rejects suit requests while plain photo orders still work.
    let appConfig;
    try {
      appConfig = await assertServiceEnabled(this.prisma, 'photo', dto.kioskId);
      if (isSuitRequested(dto.suitType) && !appConfig.services.suit) {
        await assertServiceEnabled(this.prisma, 'suit', dto.kioskId);
      }
    } catch (err) {
      if (file.path) fs.promises.unlink(file.path).catch(() => null);
      throw err;
    }

    const kiosk = await this.resolveKiosk(dto.kioskId);

    // HEIC/HEIF (iPhone): convert to JPEG before any DB row exists.
    // Failure deletes the staging file and throws 415
    // HEIC_CONVERSION_UNAVAILABLE — never store an unprocessable HEIC
    // as a photo job. Non-HEIC uploads are magic-byte checked too.
    try {
      await convertHeicFileInPlace(file);
    } catch (err) {
      if (file.path) fs.promises.unlink(file.path).catch(() => null);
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
              } finally {
                fs.closeSync(fd);
              }
            })()
          : null;
      const format = sniffImageFormat(head);
      if (!format || format === 'gif' || format === 'tiff' || format === 'heif') {
        if (file.path) fs.promises.unlink(file.path).catch(() => null);
        throw new BadRequestException(
          'ছবির ফাইলটি পড়া যাচ্ছে না (JPG, PNG, WEBP, BMP বা HEIC/HEIF দিন)');
      }
    }

    // Customer Lookup / Registration
    let customer: any = null;
    if (dto.phone) {
      try {
        customer = await this.customerService.findOrCreate(
          dto.phone,
          dto.name,
        );
        // Increment customer total jobs
        await this.prisma.customer.update({
          where: { id: customer.id },
          data: { totalJobs: { increment: 1 } },
        });
      } catch (err) {
        this.logger.warn(`Customer lookup/upsert failed: ${err.message}`);
      }
    }

    // Generate Guaranteed Unique Token (e.g. PH-20261119-8K7M)
    const token = await generateUniqueToken('PH', async (t) => {
      const exists = await this.prisma.photoJob.findUnique({
        where: { token: t },
      });
      return !!exists;
    });

    // Organize directory structure: uploads/photos/originals/YYYY/MM/DD/
    const now = new Date();
    const dateDir = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
    const targetDir = path.resolve(process.cwd(), 'uploads', 'photos', 'originals', dateDir);
    const thumbDir = path.resolve(process.cwd(), 'uploads', 'photos', 'thumbnails', dateDir);

    fs.mkdirSync(targetDir, { recursive: true });
    fs.mkdirSync(thumbDir, { recursive: true });

    // Target file path
    const rawExt = path.extname(file.originalname || '').toLowerCase();
    const fileExt = ['.jpg', '.jpeg', '.png', '.webp', '.bmp'].includes(rawExt)
      ? rawExt : '.jpg';
    const baseFilename = `${token}_orig${fileExt}`;
    const finalOriginalFullPath = path.join(targetDir, baseFilename);

    // Move file if currently at temporary multer location
    if (file.path && file.path !== finalOriginalFullPath) {
      try {
        fs.renameSync(file.path, finalOriginalFullPath);
      } catch {
        fs.copyFileSync(file.path, finalOriginalFullPath);
      }
    } else if (file.buffer) {
      fs.writeFileSync(finalOriginalFullPath, file.buffer);
    }

    // Generate thumbnail using sharp
    const thumbFilename = `${token}_thumb.jpg`;
    const finalThumbFullPath = path.join(thumbDir, thumbFilename);
    let thumbnailStoredPath: string | null = null;

    try {
      await sharp(finalOriginalFullPath)
        .resize(300, 300, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toFile(finalThumbFullPath);
      thumbnailStoredPath = toStorageRelativePath(finalThumbFullPath);
    } catch (sharpError) {
      this.logger.warn(`Thumbnail generation failed: ${sharpError.message}. Using original.`);
      thumbnailStoredPath = toStorageRelativePath(finalOriginalFullPath);
    }

    const originalImagePath = toStorageRelativePath(finalOriginalFullPath);

    // Kept only for a flagged preview, so staff can undo what the AI removed.
    let restoreImagePath: string | null = null;
    const restore = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dto.restoreImage || '');
    if (dto.needsReview === 'true' && restore) {
      const bytes = Buffer.from(restore[1], 'base64');
      if (sniffImageFormat(bytes.subarray(0, 64)) === 'jpeg') {
        const full = path.join(targetDir, `${token}_restore.jpg`);
        fs.writeFileSync(full, bytes);
        restoreImagePath = toStorageRelativePath(full);
      }
    }
    // Signed links are served from object storage when it is configured.
    if (this.storage?.s3Configured?.()) {
      await this.storage.saveFile(originalImagePath, fs.readFileSync(finalOriginalFullPath),
        fileExt === '.png' ? 'image/png' : 'image/jpeg');
      if (restoreImagePath) {
        await this.storage.saveFile(restoreImagePath,
          fs.readFileSync(path.join(targetDir, `${token}_restore.jpg`)), 'image/jpeg');
      }
    }

    const copyCount = clampCopies(dto.copyCount);
    // FE sends preset/photoType/backdropStyle/paper; legacy clients send
    // govtPreset/layoutPreset/photoCategory/sheetSize. Resolve both into
    // the existing PhotoJob/Order columns + agent dispatch settings.
    const settings = resolvePhotoOrderSettings(dto);
    // Server-side pricing only — dto.unitPrice from client is ignored.
    // appConfig already carries this shop's photo4RPrice override.
    const base4R = appConfig.photo4RPrice;
    const unitPrice = studioUnitPrice(
      base4R,
      settings.preset || settings.govtPreset || settings.layoutPreset || settings.photoCategory,
      settings.sheetSize,
    );
    const totalAmount = mulQty(unitPrice, copyCount);

    // Create Order record for unified billing
    const order = await this.prisma.order.create({
      data: {
        kioskId: kiosk.deviceId,
        customerId: customer?.id ?? null,
        serviceType: 'PHOTO_STUDIO',
        // No print file yet: filePath is set when the finished sheet is
        // uploaded (see photo-print-file.ts). No public /uploads URL.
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

    // A hand-touched preview is already the final picture. bgRemoved=false
    // tells the agent to print it as-is (persisted, so re-triggers agree).
    const preEdited = dto.preEdited === 'true';

    // Create PhotoJob record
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

    // Notify Kiosk via WebSocket to initiate AI processing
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

  /** Ask the shop PC to build the print from a job's source picture. */
  private sendToShop(deviceId: string, payload: any): boolean {
    // A finished picture already has its suit; adding one would only
    // send the job to staff review.
    if (payload.settings?.bgRemoved === false) payload.settings.suitType = 'none';
    // A shop PC does not share this server's disk: give it a signed link.
    if (payload.imagePath && this.storage) {
      payload.imageUrl = this.storage.getSignedUrl(payload.imagePath, 6 * 3600, deviceId);
    }
    return this.printGateway.emitToKiosk(deviceId, 'process_photo_job', payload);
  }

  /**
   * ২. টোকেন দিয়ে জব খোঁজা
   */
  /** Public lookup: no customer phone, no storage paths. */
  async findByToken(token: string) {
    return this.sanitizePublic(await this.findByTokenRaw(token));
  }

  private sanitizePublic(job: any) {
    if (!job) return job;
    const { customer, order, ...rest } = job;
    for (const k of Object.keys(rest)) if (/Path$/.test(k)) delete rest[k];
    return { ...rest,
      customer: customer ? { id: customer.id } : null,
      order: order ? { id: order.id, orderNumber: order.orderNumber,
        paymentStatus: order.paymentStatus, printStatus: order.printStatus,
        totalAmount: order.totalAmount } : null };
  }

  async findByIdPublic(jobId: string) {
    return this.sanitizePublic(await this.findById(jobId));
  }

  private async findByTokenRaw(token: string) {
    const job = await this.prisma.photoJob.findUnique({
      where: { token: normalizeServiceToken(token) },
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
      throw new NotFoundException(`Token ${token} পাওয়া যায়নি`);
    }

    return job;
  }

  /**
   * ৩. জব আইডি দিয়ে খোঁজা
   */
  async findById(jobId: string) {
    const job = await this.prisma.photoJob.findUnique({
      where: { id: jobId },
      include: {
        customer: true,
        order: true,
      },
    });

    if (!job) {
      throw new NotFoundException(`Photo Job ${jobId} পাওয়া যায়নি`);
    }

    return job;
  }

  /**
   * Agent uploads rendered studio output (sheet/processed) here instead of
   * assuming a shared filesystem. Kiosk-auth guarded in controller.
   */
  async uploadStudioOutput(
    jobId: string,
    deviceId: string | undefined,
    file: Express.Multer.File,
    kind = 'sheet',
    needsReview?: boolean,
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Output file required');
    if (!['sheet', 'processed', 'thumbnail'].includes(kind)) {
      throw new BadRequestException(`Unknown output kind: ${kind}`);
    }
    const job = await this.prisma.photoJob.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException(`Photo Job ${jobId} not found`);
    if (deviceId && job.kioskId !== deviceId) {
      throw new ForbiddenException('Job belongs to another kiosk');
    }
    if (['REJECTED', 'COMPLETED'].includes(job.status)) {
      throw new ConflictException(`Photo job is ${job.status}; output upload refused`);
    }
    const ext = (path.extname(file.originalname || '') || '.jpg').toLowerCase();
    if (!['.jpg', '.jpeg', '.png', '.webp', '.pdf'].includes(ext)) {
      throw new BadRequestException('Only jpg/png/webp/pdf output accepted');
    }
    const folder =
      kind === 'processed'
        ? 'photos/processed'
        : kind === 'thumbnail'
          ? 'photos/thumbnails'
          : 'photos/sheets';
    const key = `${folder}/${jobId}_${Date.now()}${ext}`;
    if (this.storage) {
      await this.storage.saveFile(key, file.buffer, file.mimetype);
    } else {
      const abs = toStorageAbsolutePath(key);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, file.buffer);
    }
    const data: any =
      kind === 'processed'
        ? { processedImagePath: key }
        : kind === 'thumbnail'
          ? { thumbnailPath: key }
          : { sheetImagePath: key };
    // A flagged photo must not become print-ready. Only the sheet makes
    // a job ready: the agent uploads the single processed photo first,
    // and a thumbnail may arrive last.
    const flagged = needsReview || (job as any).previewFlagged === true;
    if (flagged) data.status = 'NEEDS_REVIEW';
    else if (kind === 'sheet') data.status = 'READY';
    const updated = await this.prisma.photoJob.update({
      where: { id: jobId },
      data,
    });
    // The sheet is the only printable file.
    const printKey = kind === 'sheet' ? key : null;
    if (job.orderId && printKey) {
      await this.prisma.order.update({ where: { id: job.orderId },
        data: { filePath: printKey } }).catch(() => null);
    }
    // Paid before processing finished: dispatch now that a printable
    // file exists (unless flagged for operator review).
    if (printKey && !flagged && updated.status === 'READY') {
      await this.printGateway.dispatchIfPaid?.(
        { ...job, orderId: job.orderId }, printKey, 'PHOTO_STUDIO')
        ?.catch(() => null);
    }
    return { success: true, jobId, kind, path: key, status: updated.status,
      needsReview: updated.status === 'NEEDS_REVIEW',
      downloadUrl: this.storage?.getSignedUrl(key, 3600, job.kioskId) || null };
  }


  // ─── Operator review (NEEDS_REVIEW quality gate) ─────────────────────
  // Flagged photos never auto-print. An admin (JWT) or the owning kiosk
  // (device secret) lists them, then approves (dispatch print once) or
  // rejects (never print). Guard: KioskOrAdminGuard in the controller;
  // `kioskScope` is the authenticated deviceId, undefined for admins.

  private signedPreviewUrl(relPath?: string | null, kioskId?: string | null): string | null {
    if (!relPath || !this.storage) return null;
    const clean = String(relPath).replace(/\\/g, '/')
      .replace(/^.*\/uploads\//, '').replace(/^\.?\/?uploads\//, '');
    try {
      return this.storage.getSignedUrl(clean, 3600, kioskId);
    } catch {
      return null;
    }
  }

  private reviewJobView(job: any) {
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
      // Signed, expiring previews — never public /uploads URLs.
      previewUrl: this.signedPreviewUrl(
        job.sheetImagePath || job.processedImagePath || job.thumbnailPath ||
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

  async listNeedsReview(kioskScope?: string) {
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
      where: { status: 'NEEDS_REVIEW' as any, ...scope },
      include,
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    // Paid orders held for a sheet that is not coming: processing failed,
    // or has not finished for a while. Staff must act (reprocess).
    const cutoff = new Date(Date.now() - STALLED_PHOTO_MINUTES * 60_000);
    const stalled = await this.prisma.photoJob.findMany({
      where: {
        ...scope,
        order: { paymentStatus: 'COMPLETED', printStatus: { not: 'COMPLETED' } },
        OR: [
          { status: 'FAILED' as any },
          { status: 'PROCESSING', updatedAt: { lt: cutoff } },
        ],
      },
      include,
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    return {
      jobs: jobs.map((j: any) => this.reviewJobView(j)),
      count: jobs.length,
      stalled: stalled.map((j: any) => this.reviewJobView(j)),
    };
  }

  private async loadReviewJob(jobId: string, kioskScope?: string) {
    const job = await this.prisma.photoJob.findUnique({
      where: { id: jobId },
      include: {
        customer: { select: { name: true, phone: true } },
        order: true,
      },
    });
    if (!job) throw new NotFoundException(`Photo Job ${jobId} not found`);
    if (kioskScope && job.kioskId !== kioskScope) {
      throw new ForbiddenException('Job belongs to another kiosk');
    }
    return job as any;
  }

  /**
   * Approve a flagged photo. The NEEDS_REVIEW -> READY transition is a
   * single conditional update, so exactly one caller wins and dispatches
   * the print; a second approve (double-tap, retry, two operators) is a
   * no-op that never re-dispatches. Unpaid jobs become READY only —
   * payment-time dispatch then prints them. Paid jobs dispatch now
   * (PrintJob row + socket; offline kiosk picks it up via pending poll).
   */
  async approveReviewJob(jobId: string, kioskScope?: string) {
    const job = await this.loadReviewJob(jobId, kioskScope);
    if (job.status === 'NEEDS_REVIEW' &&
        !(job.sheetImagePath || job.processedImagePath)) {
      throw new ConflictException(
        'This photo has no processed sheet yet; process it again before approving');
    }
    const claimed = await this.prisma.photoJob.updateMany({
      where: { id: jobId, status: 'NEEDS_REVIEW' as any },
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
      throw new ConflictException(
        `Photo job is ${fresh.status}; only NEEDS_REVIEW jobs can be approved`);
    }

    let dispatched = false;
    let queued = false;
    const order = job.orderId
      ? await this.prisma.order.findUnique({ where: { id: job.orderId } })
      : null;
    // Paid-before-processed orders may already be printing/printed;
    // approving the flag must not produce a second copy.
    const alreadyPrinted = Boolean(
      order?.printStatus && ['PRINTING', 'COMPLETED'].includes(order.printStatus),
    );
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

  /**
   * Staff fixed a flagged photo by hand. Their picture becomes the source,
   * the shop PC builds the sheet from it as it is, and it prints if paid.
   */
  async touchUp(jobId: string, file: Express.Multer.File, kioskScope?: string) {
    if (!file?.buffer?.length) throw new BadRequestException('ছবি দিন');
    const job = await this.loadReviewJob(jobId, kioskScope);
    if (job.status !== 'NEEDS_REVIEW') {
      throw new ConflictException(
        `Photo job is ${job.status}; only NEEDS_REVIEW jobs can be touched up`);
    }
    const format = sniffImageFormat(file.buffer.subarray(0, 64));
    if (format !== 'jpeg' && format !== 'png') {
      throw new BadRequestException('Only a JPG or PNG picture is accepted');
    }
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '/');
    const key = `photos/originals/${day}/${job.token}_touch_${Date.now()}.${
      format === 'png' ? 'png' : 'jpg'}`;
    if (this.storage) {
      await this.storage.saveFile(key, file.buffer, file.mimetype);
    } else {
      const abs = toStorageAbsolutePath(key);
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
        // Already part of the touched picture.
        brightness: 0, contrast: 0, saturation: 0, sharpness: 0, smoothing: 0,
        status: 'PROCESSING',
      },
    });
    if (job.orderId) {
      // The old sheet must never print.
      await this.prisma.order.update({
        where: { id: job.orderId }, data: { filePath: null },
      }).catch(() => null);
    }
    await this.triggerProcessing(jobId);
    return { success: true, jobId, status: 'PROCESSING' };
  }

  /** Reject a flagged photo: terminal, never prints. Idempotent. */
  async rejectReviewJob(jobId: string, kioskScope?: string, reason?: string) {
    const job = await this.loadReviewJob(jobId, kioskScope);
    const claimed = await this.prisma.photoJob.updateMany({
      where: { id: jobId, status: 'NEEDS_REVIEW' as any },
      data: { status: 'REJECTED' as any },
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
      throw new ConflictException(
        `Photo job is ${fresh.status}; only NEEDS_REVIEW jobs can be rejected`);
    }
    if (reason) {
      this.logger.warn(`Photo job ${job.token} rejected by operator: ${reason}`);
    }
    let refundRequired = false;
    if (job.orderId) {
      const order = await this.prisma.order.findUnique({ where: { id: job.orderId } });
      refundRequired = order?.paymentStatus === 'COMPLETED';
      // Stop any queued print; payment itself is refunded manually by
      // the shop (no gateway refund flow yet) — surfaced, not hidden.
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

  /** Print dispatch for an approved, paid photo job (mirrors payments). */
  private async dispatchApprovedPrint(job: any, order: any) {
    const relPath = job.sheetImagePath || job.processedImagePath;
    await this.prisma.order.update({
      where: { id: order.id },
      data: { filePath: relPath, printStatus: 'QUEUED' },
    }).catch(() => null);
    try {
      await (this.prisma as any).printJob?.create({
        data: {
          orderId: order.id, kioskId: order.kioskId, status: 'QUEUED',
          payload: {
            fileName: order.fileName, copyCount: order.copyCount,
            paperSize: order.paperSize, source: 'operator_approve',
            token: job.token,
          },
        },
      });
    } catch { /* PrintJob table pending migration; pending-poll fallback */ }

    const kiosk: any = await this.prisma.kiosk.findUnique({
      where: { deviceId: order.kioskId },
      include: { printers: { where: { isActive: true } } },
    }).catch(() => null);
    const printer = job.printerName
      ? { windowsName: job.printerName }
      : selectPrinterForRole(kiosk?.printers, 'photo', true);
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
    // Offline kiosk: order + PrintJob stay QUEUED for the pending poll.
    return { dispatched, queued: true };
  }

  /**
   * ৪. AI Processing শুরু করা
   */
  async triggerProcessing(jobId: string) {
    const job = await this.findById(jobId);
    const kiosk = await this.resolveKiosk(job.kioskId);

    const fullOriginalPath = toStorageAbsolutePath(job.originalImagePath);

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
        // preset/photoType/sheet re-derived from persisted columns;
        // backdropStyle has no column, so a re-trigger falls back to flat.
        ...(() => {
          const derived = resolvePhotoOrderSettings({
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

  /**
   * ৫. রিপ্রিন্ট — পুরনো টোকেন দিয়ে আবার প্রিন্ট
   */
  async reprint(token: string, dto: ReprintPhotoJobDto) {
    const job = await this.findByTokenRaw(token);
    if (['NEEDS_REVIEW', 'REJECTED', 'PROCESSING', 'FAILED'].includes(job.status)) {
      throw new ConflictException(
        `Photo job is ${job.status}; it cannot be reprinted`);
    }
    const kiosk = await this.resolveKiosk(dto.kioskId || job.kioskId);
    await assertShopOrderAllowed(this.prisma, kiosk.deviceId, 'reprint');

    // Printable file: sheet, else processed image. Never the upload.
    const relativePrintPath = job.sheetImagePath || job.processedImagePath;

    if (!relativePrintPath) {
      throw new BadRequestException('প্রিন্ট করার কোনো ইমেজ ফাইল পাওয়া যায়নি');
    }

    const absolutePrintPath = toStorageAbsolutePath(relativePrintPath);
    if (!fs.existsSync(absolutePrintPath)) {
      throw new BadRequestException(
        'প্রিন্ট ফাইল সার্ভারে আর পাওয়া যাচ্ছে না। পুনরায় প্রসেস করতে হবে।',
      );
    }

    const copyCount = clampCopies(dto.copyCount || job.copyCount || 1);
    const paperType = dto.paperType || job.paperType;
    const printerName = dto.printerName || job.printerName;
    // reprint pricing: fail-closed (503 on DB error, never default prices)
    const appConfig = await loadAppConfigStrict(this.prisma, kiosk.deviceId);
    const reprintAmount = mulQty(studioUnitPrice(appConfig.photo4RPrice, job.govtPreset || job.layoutPreset), copyCount);

    // Update PhotoJob reprint metadata
    const updatedJob = await this.prisma.photoJob.update({
      where: { token: job.token },
      data: {
        reprintCount: { increment: 1 },
        lastReprintAt: new Date(),
        // Status stays as-is until the reprint order is paid/printed;
        // amountPaid is 0 until payment (was recorded as paid upfront).
      },
    });

    // Create new Order for this reprint so billing tracks it
    const reprintOrder = await this.prisma.order.create({
      data: {
        kioskId: kiosk.deviceId,
        customerId: job.customerId,
        serviceType: 'REPRINT',
        filePath: relativePrintPath,
        fileUrl: null, // signed URL resolved from filePath at dispatch
        fileName: `Reprint-${job.token}`,
        copyCount,
        isColor: true,
        paperSize: (job as any).order?.paperSize || '4R',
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

  /**
   * ৬. Settings Update (AI প্রসেসিং প্যারামিটার পরিবর্তন)
   */
  async updateSettings(jobId: string, dto: UpdateSettingsDto) {
    const job = await this.findById(jobId);
    // Terminal jobs must not be resurrected/reprocessed by the public
    // settings endpoint, and a paid order's settings are locked
    // (changing preset/paper after payment = pay-cheap-print-expensive).
    if (['REJECTED', 'COMPLETED', 'FAILED'].includes(job.status)) {
      throw new ConflictException(
        `Photo job is ${job.status}; settings cannot be changed`);
    }
    if (job.order?.paymentStatus === 'COMPLETED') {
      throw new ConflictException(
        'Order already paid; photo settings cannot be changed');
    }
    // Reprocessing would lift the print block; only staff may do that.
    if (job.status === 'NEEDS_REVIEW') {
      throw new ConflictException(
        'দোকানের কর্মী ছবিটি যাচাই করছেন; এখন বদলানো যাবে না');
    }
    if (isSuitRequested(dto.suitType)) {
      await assertServiceEnabled(this.prisma, 'suit', job.kioskId);
    }

    const settings = resolvePhotoOrderSettings({
      ...dto,
      preset: dto.preset || job.govtPreset || undefined,
      // A preset change re-derives the layout; otherwise keep the job's.
      layoutPreset: dto.layoutPreset || (dto.preset ? undefined : job.layoutPreset),
      sheetSize: dto.sheetSize || job.order?.paperSize || undefined,
    });
    const updatePayload: any = {};
    if (dto.bgColor !== undefined) updatePayload.bgColor = dto.bgColor;
    if (dto.layoutPreset !== undefined || dto.preset !== undefined)
      updatePayload.layoutPreset = settings.layoutPreset;
    if (dto.govtPreset !== undefined || dto.preset !== undefined)
      updatePayload.govtPreset = settings.govtPreset;
    if (dto.suitType !== undefined) updatePayload.suitType = dto.suitType;
    if (dto.brightness !== undefined) updatePayload.brightness = Number(dto.brightness);
    if (dto.contrast !== undefined) updatePayload.contrast = Number(dto.contrast);
    if (dto.saturation !== undefined) updatePayload.saturation = Number(dto.saturation);
    if (dto.sharpness !== undefined) updatePayload.sharpness = Number(dto.sharpness);
    if (dto.smoothing !== undefined) updatePayload.smoothing = Number(dto.smoothing);
    if (dto.copyCount !== undefined) updatePayload.copyCount = clampCopies(dto.copyCount);
    if (dto.paperType !== undefined) updatePayload.paperType = dto.paperType;
    if (dto.printerName !== undefined) updatePayload.printerName = dto.printerName;
    // New look requested on a hand-touched (print-as-is) job: run the AI again.
    if (job.bgRemoved === false && (dto.bgColor !== undefined ||
        dto.suitType !== undefined || dto.preset !== undefined)) {
      updatePayload.bgRemoved = true;
    }

    if (dto.triggerProcess !== false) {
      updatePayload.status = 'PROCESSING';
    }

    // Copy-count AND preset/layout changes must reprice job+order
    // (pay-for-cheap-preset-print-expensive hole).
    const presetChanged =
      updatePayload.layoutPreset !== undefined ||
      updatePayload.govtPreset !== undefined;
    if (presetChanged ||
        (updatePayload.copyCount !== undefined &&
          updatePayload.copyCount !== job.copyCount)) {
      // reprice: fail-closed (503 on DB error, never default prices)
      const appConfig = await loadAppConfigStrict(this.prisma, job.kioskId);
      const unitPrice = studioUnitPrice(
        appConfig.photo4RPrice,
        settings.preset || settings.govtPreset || settings.layoutPreset ||
          settings.photoCategory,
        settings.sheetSize,
      );
      updatePayload.unitPrice = unitPrice;
      updatePayload.totalAmount = mulQty(unitPrice, updatePayload.copyCount ?? job.copyCount);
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
      const fullOriginalPath = toStorageAbsolutePath(updated.originalImagePath);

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

  private getAiVisionConfig() {
    const isProd = process.env.NODE_ENV === 'production';
    const rawUrl = (process.env.AI_VISION_URL || '').trim();
    const apiKey = (process.env.AI_VISION_API_KEY || '').trim();
    if (isProd && !rawUrl) {
      throw new ServiceUnavailableException('AI_VISION_URL is required in production');
    }
    if (isProd && !apiKey) {
      throw new ServiceUnavailableException('AI_VISION_API_KEY is required in production');
    }
    const baseUrl = (rawUrl || 'http://localhost:8000').replace(/\/+$/, '');
    return { baseUrl, apiKey };
  }

  private buildAiHeaders(): Record<string, string> {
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
        throw new ServiceUnavailableException(`AI Vision health returned ${res.status}`);
      }
      return await res.json();
    } catch (err: any) {
      throw new ServiceUnavailableException(
        `AI Vision service unreachable (${baseUrl}): ${err?.message || err}`,
      );
    }
  }

  /** Keep the AI service's meaning (bad photo vs busy vs broken) so
   *  clients can react correctly, without leaking its internals. */
  private toAiProxyError(status: number, body: string): HttpException {
    if (status === 400 || status === 413 || status === 415) {
      let detail: any;
      try {
        detail = JSON.parse(body)?.error;
      } catch {
        detail = undefined;
      }
      return new HttpException(
        {
          statusCode: status,
          code: detail?.code || 'invalid_photo',
          message: detail?.message || 'The photo could not be processed',
        },
        status,
      );
    }
    if (status === 429 || status === 503 || status === 401 || status === 403) {
      // 401/403 is our own API-key misconfiguration, not the customer's.
      return new ServiceUnavailableException(
        'AI Vision service is busy or unavailable; please retry shortly');
    }
    if (status === 504) {
      return new HttpException(
        'AI processing timed out; please retry', HttpStatus.GATEWAY_TIMEOUT);
    }
    return new HttpException('AI processing failed', HttpStatus.BAD_GATEWAY);
  }

  async processPortraitViaAi(
    file?: Express.Multer.File,
    params?: Record<string, any>,
  ): Promise<Buffer> {
    const res = await this.processPortraitViaAiDetailed(file, params);
    return res.buffer ?? Buffer.alloc(0);
  }

  async processPortraitViaAiDetailed(
    file?: Express.Multer.File,
    params?: Record<string, any>,
  ): Promise<{
    buffer?: Buffer;
    json?: any;
    contentType: string;
    headers: Record<string, string>;
  }> {
    if (!file) {
      throw new BadRequestException('ছবি আপলোড করা বাধ্যতামূলক');
    }
    const rawBuffer = file.buffer || (file.path ? fs.readFileSync(file.path) : null);
    if (!rawBuffer) {
      throw new BadRequestException('ছবির ডেটা পাওয়া যায়নি');
    }
    // Optional kiosk binding: when the client sends kioskId it must be
    // a registered kiosk; REQUIRE_KIOSK_FOR_AI=true makes it mandatory
    // (flip after the frontend sends kioskId with ai-process).
    const kioskId = String(params?.kioskId || params?.deviceId || '').trim();
    if (kioskId) {
      await this.resolveKiosk(kioskId);
    } else if (process.env.REQUIRE_KIOSK_FOR_AI === 'true') {
      throw new BadRequestException(
        'kioskId is required: scan the shop QR code and try again');
    }
    // Magic-byte validation + HEIC->JPEG conversion. Arbitrary blobs
    // are never forwarded to the AI service.
    const normalized = await normalizeImageBuffer(file, rawBuffer);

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
        // Debug layers are extra full-size base64 payloads; never let
        // an anonymous caller request them unless ops opted in.
        if (key === 'include_debug' &&
            process.env.ALLOW_AI_DEBUG !== 'true') {
          continue;
        }
        form.append(key, String(params[key]).slice(0, 64));
      }
    }

    const wantJson =
      String(params?.response_format || 'binary').trim().toLowerCase() === 'json';

    const maxConcurrent = Math.max(
      1, parseInt(process.env.AI_PROXY_MAX_CONCURRENT || '', 10) || 4);
    if (this.aiProxyInFlight >= maxConcurrent) {
      throw new HttpException(
        'AI processing is busy right now; please retry in a few seconds',
        HttpStatus.TOO_MANY_REQUESTS);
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
        // Full detail goes to the log only; the client gets a safe error.
        this.logger.warn(
          `AI Vision returned ${res.status}: ${String(text).slice(0, 500)}`);
        throw this.toAiProxyError(res.status, text);
      }

      const forwardedHeaders: Record<string, string> = {};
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
          if (val) forwardedHeaders[hn] = val;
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
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      this.logger.error(
        `AI Vision request to ${baseUrl} failed: ${err?.message || err}`);
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new HttpException(
          'AI processing timed out; please retry', HttpStatus.GATEWAY_TIMEOUT);
      }
      throw new ServiceUnavailableException('AI Vision service unavailable');
    } finally {
      this.aiProxyInFlight--;
    }
  }

  /**
   * ৭. ফেস ডিটেকশন (AI Vision Service -> Sharp Aspect Fallback)
   */
  async detectFace(file?: Express.Multer.File) {
    if (!file) {
      return { hasFace: false, error: 'No image provided' };
    }
    try {
      const rawBuffer = file.buffer || (file.path ? fs.readFileSync(file.path) : null);
      if (!rawBuffer) return { hasFace: false };
      // HEIC->JPEG + magic-byte validation (415 on unsupported).
      const normalized = await normalizeImageBuffer(file, rawBuffer);
      const buffer = normalized.buffer;

      const { baseUrl } = this.getAiVisionConfig();
      try {
        const form = new FormData();
        form.append(
          'file',
          new Blob([new Uint8Array(buffer)], { type: normalized.mimetype }),
          normalized.filename,
        );
        const aiRes = await fetch(`${baseUrl}/api/v1/detect-face`, {
          method: 'POST',
          headers: this.buildAiHeaders(),
          body: form,
          signal: AbortSignal.timeout(5000),
        });
        if (aiRes.ok) {
          return await aiRes.json();
        }
      } catch {
        // AI Vision offline — fall through to lightweight Sharp check
      }

      const meta = await sharp(buffer).metadata();
      const w = meta.width || 1;
      const h = meta.height || 1;
      const ratio = w / h;
      const isPortrait = ratio >= 0.5 && ratio <= 1.25;

      // AI offline: image shape says nothing about faces, so report
      // "unknown" instead of claiming a face was found.
      return {
        hasFace: null,
        verified: false,
        width: w,
        height: h,
        aspectRatio: ratio,
        isPortrait,
        source: 'sharp_fallback',
      };
    } catch (e) {
      if (e instanceof HttpException) throw e;
      return { hasFace: false, error: e.message };
    }
  }

  /**
   * ৮. 300 DPI শিট ও প্রিন্ট-রেডি PDF কম্পোজিশন
   */
  async composePrintSheet(
    file: Express.Multer.File,
    layoutJson?: string,
    drawBorder: boolean = true,
  ) {
    if (!file) {
      throw new BadRequestException('ছবি আবশ্যক');
    }

    const rawPhotoBuffer = file.buffer || (file.path ? fs.readFileSync(file.path) : null);
    if (!rawPhotoBuffer) {
      throw new BadRequestException('ছবির বাফার পাওয়া যায়নি');
    }
    const { buffer: photoBuffer } =
      await normalizeImageBuffer(file, rawPhotoBuffer);

    let layout: LayoutPlan;
    if (layoutJson) {
      try {
        layout = JSON.parse(layoutJson);
        const dims = [layout.paperWidthPx, layout.paperHeightPx,
          layout.photoWidthPx, layout.photoHeightPx];
        if (dims.some((d) => !Number.isFinite(d) || d < 50 || d > 6000) ||
            !Array.isArray(layout.slots) || layout.slots.length > 100 ||
            layout.slots.some((sl: any) =>
              ![sl?.x, sl?.y, sl?.width, sl?.height]
                .every((n) => Number.isFinite(n) && n >= 0 && n <= 6000))) {
          throw new BadRequestException('Invalid sheet layout');
        }
      } catch {
        // Never print a different layout from the one that was asked for.
        throw new BadRequestException('Invalid sheet layout');
      }
    } else {
      layout = computeSheetLayout({
        paperWidthPx: 1200,
        paperHeightPx: 1800,
        photoWidthPx: 450,
        photoHeightPx: 570,
      });
    }

    const output = await generatePrintSheet({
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

    const { sheetPath, pdfPath } = await saveSheetAndPdf(output, targetDir, baseName);

    return {
      success: true,
      sheetUrl: toStorageRelativePath(sheetPath),
      pdfUrl: toStorageRelativePath(pdfPath),
      widthPx: output.widthPx,
      heightPx: output.heightPx,
      dpi: 300,
    };
  }
}
