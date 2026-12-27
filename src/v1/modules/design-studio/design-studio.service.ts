import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  Optional,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { PrintGateway } from '../print-gateway/print.gateway';
import { CustomerService } from '../customer/customer.service';
import { generateUniqueToken, normalizeServiceToken } from '../../common/utils/token.util';
import {
  toStorageAbsolutePath,
} from '../../common/utils/path.util';
import { CreateDesignJobDto } from './dto/create-design-job.dto';
import { ReprintDesignJobDto } from './dto/reprint-design-job.dto';
import * as fs from 'fs';
import * as path from 'path';
import { StorageService } from '../../shared/storage/storage.service';
import { designTotal, designMinQuantity, normalizeDesignPaper, designChargedUnitPrice, designChargedTotal } from './design-pricing';
import { assertServiceEnabled, assertShopOrderAllowed, loadAppConfig, loadAppConfigStrict } from '../config/app-config';
import { detailsErased, DETAILS_ERASED_MESSAGE } from '../../common/retention';

@Injectable()
export class DesignStudioService {
  private readonly logger = new Logger(DesignStudioService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly printGateway: PrintGateway,
    private readonly customerService: CustomerService,
    @Optional() private readonly storage?: StorageService,
  ) {}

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


  /** Public token/id lookup must not leak form data (NID, addresses),
   *  customer phone, or storage paths. Internal callers use raw finders. */
  private sanitize(job: any) {
    if (!job) return job;
    const { customer, order, designData, docData, ...rest } = job;
    for (const k of Object.keys(rest)) if (/Path$/.test(k)) delete rest[k];
    return { ...rest,
      customer: customer ? { id: customer.id } : null,
      order: order ? { id: order.id, orderNumber: order.orderNumber,
        paymentStatus: order.paymentStatus, printStatus: order.printStatus,
        totalAmount: order.totalAmount } : null };
  }

  private assertDataSize(data: any) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new BadRequestException('সঠিক ডাটা দিন');
    }
    if (JSON.stringify(data).length > 65536) {
      throw new BadRequestException('ডাটা অতিরিক্ত বড় (সর্বোচ্চ 64KB)');
    }
  }

  private fileAvailable(rel: string): boolean {
    try {
      if (this.storage) return this.storage.fileExists(rel);
      return fs.existsSync(toStorageAbsolutePath(rel));
    } catch { return false; }
  }

  /**
   * ১. নতুন ডিজাইন জব তৈরি
   */
  async createDesignJob(dto: CreateDesignJobDto) {
    const appConfig = await assertServiceEnabled(this.prisma, 'design', dto.kioskId);
    this.assertDataSize(dto.designData);
    const d: any = dto.designData;
    if (!String(d.companyName || d.instituteName || d.shopName || '').trim() &&
        !String(d.ownerName || d.studentName || d.employeeName || d.proprietor || '').trim()) {
      throw new BadRequestException('প্রতিষ্ঠান/দোকান বা মালিকের নাম আবশ্যক');
    }
    const minQty = designMinQuantity(dto.serviceType);
    if ((Number(dto.copyCount) || minQty) < minQty) {
      throw new BadRequestException(`সর্বনিম্ন অর্ডার ${minQty} কপি`);
    }
    const paperSize = normalizeDesignPaper(dto.serviceType, dto.paperSize);
    const kiosk = await this.resolveKiosk(dto.kioskId);

    let customer: any = null;
    if (dto.phone) {
      try {
        customer = await this.customerService.findOrCreate(
          dto.phone,
          dto.name,
        );
        await this.prisma.customer.update({
          where: { id: customer.id },
          data: { totalJobs: { increment: 1 } },
        });
      } catch (err) {
        this.logger.warn(`Customer lookup/upsert failed: ${err.message}`);
      }
    }

    const token = await generateUniqueToken('DS', async (t) => {
      const exists = await this.prisma.designJob.findUnique({
        where: { token: t },
      });
      return !!exists;
    });

    // Server-side pricing; client dto.unitPrice ignored.
    const priced = designTotal(dto.serviceType, Number(dto.copyCount) || minQty, paperSize, dto.isDoubleSide, appConfig.designPrices[String(dto.serviceType).toUpperCase()]);
    const copyCount = priced.copyCount;
    const unitPrice = priced.unitPrice;
    const totalAmount = priced.totalAmount;

    // Create Order for billing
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

    // Notify kiosk to render high-res PDF (false = kiosk offline, job
    // stays RENDERING until triggerRender/reconnect; tell the customer).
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

  /**
   * ২. রেন্ডার ট্রিগার করা
   */
  async triggerRender(jobId: string) {
    const job = await this.findById(jobId);
    if (detailsErased(job.designData, job.createdAt, 'designs')) {
      throw new BadRequestException(DETAILS_ERASED_MESSAGE);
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

  /**
   * ৩. টোকেন দিয়ে জব খোঁজা
   */
  async findByToken(token: string) {
    return this.sanitize(await this.findByTokenRaw(token));
  }

  private async findByTokenRaw(token: string) {
    const job = await this.prisma.designJob.findUnique({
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
   * ৪. আইডি দিয়ে জব খোঁজা
   */
  async findByIdPublic(jobId: string) {
    return this.sanitize(await this.findById(jobId));
  }

  async findById(jobId: string) {
    const job = await this.prisma.designJob.findUnique({
      where: { id: jobId },
      include: {
        customer: true,
        order: true,
      },
    });

    if (!job) {
      throw new NotFoundException(`Design Job ${jobId} পাওয়া যায়নি`);
    }

    return job;
  }

  /**
   * ৫. রিপ্রিন্ট
   */
  async reprint(token: string, dto: ReprintDesignJobDto) {
    const job = await this.findByTokenRaw(token);
    if (!['READY', 'PRINTING', 'COMPLETED'].includes(job.status)) {
      throw new BadRequestException(`Job is ${job.status}; it cannot be reprinted`);
    }
    const kiosk = await this.resolveKiosk(dto.kioskId || job.kioskId);
    await assertShopOrderAllowed(this.prisma, kiosk.deviceId, 'reprint');

    const relativePrintPath = job.printFilePath;
    if (!relativePrintPath) {
      throw new BadRequestException(
        'ডিজাইনটি এখনও রেন্ডার সম্পন্ন হয়নি বা প্রিন্ট ফাইল অনুপস্থিত',
      );
    }

    if (!this.fileAvailable(relativePrintPath)) {
      throw new BadRequestException(
        'প্রিন্ট PDF সার্ভারে খুঁজে পাওয়া যায়নি। পুনরায় রেন্ডার করতে হবে।',
      );
    }

    // Same minimum as a new order. An older job that was accepted with fewer
    // copies can still be repeated exactly as it was.
    const minQty = Math.min(designMinQuantity(job.serviceType), job.copyCount || Infinity);
    if ((Number(dto.copyCount) || minQty) < minQty) {
      throw new BadRequestException(`সর্বনিম্ন অর্ডার ${minQty} কপি`);
    }

    // Capped copy count is what is priced AND what the order prints;
    // previously order.copyCount was uncapped (pay for 10k, print 999999).
    // reprint order pricing: fail-closed (503 on DB error, never default prices)
    const appConfig = await loadAppConfigStrict(this.prisma, kiosk.deviceId);
    const priced = designTotal(job.serviceType,
      Number(dto.copyCount) || job.copyCount || 100, job.paperSize, job.isDoubleSide,
      appConfig.designPrices[String(job.serviceType).toUpperCase()]);
    const copyCount = priced.copyCount;
    const reprintAmount = priced.totalAmount;

    const updatedJob = await this.prisma.designJob.update({
      where: { token: job.token },
      data: {
        reprintCount: { increment: 1 },
        lastReprintAt: new Date(),
        // status stays READY until payment dispatch actually prints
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


  /** Agent uploads rendered output here (no shared-filesystem assumption).
   *  Kiosk-auth guarded in controller; device must own the job. */
  async uploadOutput(jobId: string, deviceId: string,
                     file: Express.Multer.File, kind = 'print') {
    if (!file?.buffer?.length) throw new BadRequestException('Output file required');
    if (!['print', 'preview'].includes(kind)) {
      throw new BadRequestException(`Unknown output kind: ${kind}`);
    }
    const job: any = await this.prisma.designJob.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Job not found');
    if (deviceId && job.kioskId !== deviceId) {
      throw new ForbiddenException('Job belongs to another kiosk');
    }
    if (job.status === 'COMPLETED') {
      throw new BadRequestException('Job already completed; output upload refused');
    }
    const ext = (path.extname(file.originalname || '') || '').toLowerCase();
    const isPdf = file.buffer.subarray(0, 5).toString() === '%PDF-';
    const isJpg = file.buffer[0] === 0xff && file.buffer[1] === 0xd8;
    if (kind === 'preview' ? !(isJpg && ['.jpg', '.jpeg'].includes(ext))
                           : !(isPdf && ext === '.pdf')) {
      throw new BadRequestException(
        kind === 'preview' ? 'Preview must be a JPEG' : 'Print file must be a PDF');
    }
    const key = `designs/${kind}/${jobId}_${Date.now()}${ext}`;
    if (this.storage) await this.storage.saveFile(key, file.buffer, file.mimetype);
    else {
      const abs = toStorageAbsolutePath(key);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, file.buffer);
    }
    const data: any = kind === 'preview'
      ? { previewImagePath: key }
      : { printFilePath: key, status: 'READY' };
    await this.prisma.designJob.update({ where: { id: jobId }, data });
    if (kind !== 'preview' && job.orderId) {
      await this.prisma.order.update({ where: { id: job.orderId },
        data: { filePath: key } }).catch(() => null);
      // Paid before render finished (HTTP upload path): dispatch now,
      // mirroring the socket *_rendered handlers.
      await this.printGateway.dispatchIfPaid?.(
        { ...job, orderId: job.orderId }, key, 'DESIGN_STUDIO')
        ?.catch(() => null);
    }
    return { success: true, jobId, kind, path: key };
  }

  /**
   * ৬. ডিজাইন টেমপ্লেট ক্যাটালগ
   */
  async getTemplates() {
    const templates = [
      {
        id: 'ocean-luxury-card',
        name: 'Ocean Luxury Visiting Card',
        category: 'VISITING_CARD',
        serviceType: 'VISITING_CARD',
        thumbnailUrl: '/templates/cards/ocean-luxury.png',
        dimensions: { width: 3.5, height: 2, unit: 'inch', dpi: 300 },
        defaultPrice: 0, // filled from pricing table below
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
        defaultPrice: 0, // filled from pricing table below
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
        defaultPrice: 0, // filled from pricing table below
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
        defaultPrice: 0, // filled from pricing table below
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
        defaultPrice: 0, // filled from pricing table below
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
        defaultPrice: 0, // filled from pricing table below
        minQuantity: 50,
        fields: [
          { key: 'shopName', label: 'দোকানের নাম', type: 'text' },
          { key: 'proprietor', label: 'প্রোপাইটর', type: 'text' },
          { key: 'address', label: 'ঠিকানা', type: 'text' },
          { key: 'phone', label: 'মোবাইল', type: 'text' },
        ],
      },
    ];
    // Displayed price must equal charged price: derive from pricing
    // table at the normalized print paper (banner charges A3 rates,
    // so showing the A4 unit price understated it by half).
    const appConfig = await loadAppConfig(this.prisma);
    return templates.map((t: any) => ({
      ...t,
      minQuantity: designMinQuantity(t.serviceType),
      unitPrice: designChargedUnitPrice(t.serviceType, false,
        appConfig.designPrices[String(t.serviceType).toUpperCase()]),
      defaultPrice: designChargedTotal(t.serviceType,
        designMinQuantity(t.serviceType), false,
        appConfig.designPrices[String(t.serviceType).toUpperCase()]).totalAmount,
    }));
  }
}
