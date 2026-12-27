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
import { CreateDocumentJobDto } from './dto/create-document-job.dto';
import { ReprintDocumentJobDto } from './dto/reprint-document-job.dto';
import * as fs from 'fs';
import * as path from 'path';
import { StorageService } from '../../shared/storage/storage.service';
import { documentTotal, normalizeDocumentPaper } from '../design-studio/design-pricing';
import { assertServiceEnabled, assertShopOrderAllowed, loadAppConfig, loadAppConfigStrict } from '../config/app-config';
import { detailsErased, DETAILS_ERASED_MESSAGE } from '../../common/retention';

@Injectable()
export class DocumentStudioService {
  private readonly logger = new Logger(DocumentStudioService.name);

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
   * ১. নতুন ডকুমেন্ট জব তৈরি
   */
  async createDocumentJob(dto: CreateDocumentJobDto) {
    const appConfig = await assertServiceEnabled(this.prisma, 'document', dto.kioskId);
    this.assertDataSize(dto.docData);
    const d: any = dto.docData;
    const partyName = (x: any) => typeof x === 'string' ? x : x?.name;
    if (dto.docType === 'CV_RESUME' &&
        !String(d.personal?.name || d.fullName || d.name || '').trim()) {
      throw new BadRequestException('CV-এর জন্য নাম আবশ্যক');
    }
    if ((dto.docType === 'LEGAL_DEED' || dto.docType === 'AFFIDAVIT') &&
        !String(partyName(d.firstParty) || partyName(d.deponent) || '').trim()) {
      throw new BadRequestException('১ম পক্ষের নাম আবশ্যক');
    }
    if ((dto.docType === 'GENERAL_TYPING' || dto.docType === 'GOVT_FORM') &&
        !String(d.body || d.content || d.title || '').trim()) {
      throw new BadRequestException('ডকুমেন্টের বিষয়বস্তু আবশ্যক');
    }
    const paperSize = normalizeDocumentPaper(dto.paperSize);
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

    const token = await generateUniqueToken('DC', async (t) => {
      const exists = await this.prisma.documentJob.findUnique({
        where: { token: t },
      });
      return !!exists;
    });

    // Server-side pricing; client dto.unitPrice ignored.
    const priced = documentTotal(dto.docType, Number(dto.pageCount) || 1, Number(dto.copyCount) || 1, dto.isColor, appConfig.documentPrices[String(dto.docType).toUpperCase()]);
    const pageCount = priced.pageCount;
    const copyCount = priced.copyCount;
    const totalAmount = priced.totalAmount;

    // Create Order for billing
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

    // Notify kiosk agent to render document via WeasyPrint / Headless Chromium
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

  /**
   * ২. রেন্ডার ট্রিগার করা
   */
  async triggerRender(jobId: string) {
    const job = await this.findById(jobId);
    if (detailsErased(job.docData, job.createdAt, 'documents')) {
      throw new BadRequestException(DETAILS_ERASED_MESSAGE);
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

  /**
   * ৩. টোকেন দিয়ে জব খোঁজা
   */
  async findByToken(token: string) {
    return this.sanitize(await this.findByTokenRaw(token));
  }

  private async findByTokenRaw(token: string) {
    const job = await this.prisma.documentJob.findUnique({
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
    const job = await this.prisma.documentJob.findUnique({
      where: { id: jobId },
      include: {
        customer: true,
        order: true,
      },
    });

    if (!job) {
      throw new NotFoundException(`Document Job ${jobId} পাওয়া যায়নি`);
    }

    return job;
  }

  /**
   * ৫. রিপ্রিন্ট
   */
  async reprint(token: string, dto: ReprintDocumentJobDto) {
    const job = await this.findByTokenRaw(token);
    if (!['READY', 'PRINTING', 'COMPLETED'].includes(job.status)) {
      throw new BadRequestException(`Job is ${job.status}; it cannot be reprinted`);
    }
    const kiosk = await this.resolveKiosk(dto.kioskId || job.kioskId);
    await assertShopOrderAllowed(this.prisma, kiosk.deviceId, 'reprint');

    const relativePrintPath = job.outputFilePath;
    if (!relativePrintPath) {
      throw new BadRequestException(
        'ডকুমেন্টটি এখনও জেনারেট সম্পন্ন হয়নি বা প্রিন্ট PDF অনুপস্থিত',
      );
    }

    if (!this.fileAvailable(relativePrintPath)) {
      throw new BadRequestException(
        'ডকুমেন্ট PDF সার্ভারে খুঁজে পাওয়া যায়নি। পুনরায় জেনারেট করতে হবে।',
      );
    }

    // reprint order pricing: fail-closed (503 on DB error, never default prices)
    const appConfig = await loadAppConfigStrict(this.prisma, kiosk.deviceId);
    const priced = documentTotal(job.docType, job.pageCount || 1,
      Number(dto.copyCount) || job.copyCount || 1, job.isColor,
      appConfig.documentPrices[String(job.docType).toUpperCase()]);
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


  /** Agent uploads rendered output here (no shared-filesystem assumption).
   *  Kiosk-auth guarded in controller; device must own the job. */
  async uploadOutput(jobId: string, deviceId: string,
                     file: Express.Multer.File, kind = 'output') {
    if (!file?.buffer?.length) throw new BadRequestException('Output file required');
    if (!['output', 'preview'].includes(kind)) {
      throw new BadRequestException(`Unknown output kind: ${kind}`);
    }
    const job: any = await this.prisma.documentJob.findUnique({ where: { id: jobId } });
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
    const key = `documents/${kind}/${jobId}_${Date.now()}${ext}`;
    if (this.storage) await this.storage.saveFile(key, file.buffer, file.mimetype);
    else {
      const abs = toStorageAbsolutePath(key);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, file.buffer);
    }
    const data: any = kind === 'preview'
      ? { previewImagePath: key }
      : { outputFilePath: key, status: 'READY' };
    await this.prisma.documentJob.update({ where: { id: jobId }, data });
    if (kind !== 'preview' && job.orderId) {
      await this.prisma.order.update({ where: { id: job.orderId },
        data: { filePath: key } }).catch(() => null);
      // Paid before render finished (HTTP upload path): dispatch now,
      // mirroring the socket *_rendered handlers.
      await this.printGateway.dispatchIfPaid?.(
        { ...job, orderId: job.orderId }, key, 'DOCUMENT_SERVICE')
        ?.catch(() => null);
    }
    return { success: true, jobId, kind, path: key };
  }

  /**
   * ৬. ডকুমেন্ট টাইপ তালিকা
   */
  async getTypes() {
    const appConfig = await loadAppConfig(this.prisma);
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
    return types.map((t: any) => ({
      ...t,
      defaultPricePerPage: documentTotal(t.type, 1, 1, false,
        appConfig.documentPrices[String(t.type).toUpperCase()]).unitPrice,
    }));
  }
}
