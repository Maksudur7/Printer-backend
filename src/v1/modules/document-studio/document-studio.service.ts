import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { PrintGateway } from '../print-gateway/print.gateway';
import { CustomerService } from '../customer/customer.service';
import { generateUniqueToken } from '../../common/utils/token.util';
import {
  toStorageRelativePath,
  toStorageAbsolutePath,
} from '../../common/utils/path.util';
import { CreateDocumentJobDto } from './dto/create-document-job.dto';
import { ReprintDocumentJobDto } from './dto/reprint-document-job.dto';
import * as fs from 'fs';

@Injectable()
export class DocumentStudioService {
  private readonly logger = new Logger(DocumentStudioService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly printGateway: PrintGateway,
    private readonly customerService: CustomerService,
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

  /**
   * ১. নতুন ডকুমেন্ট জব তৈরি
   */
  async createDocumentJob(dto: CreateDocumentJobDto) {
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

    const pageCount = Number(dto.pageCount) || 1;
    const copyCount = Number(dto.copyCount) || 1;
    const unitPrice = Number(dto.unitPrice) || (dto.isColor ? 10.0 : 5.0);
    const totalAmount = unitPrice * pageCount * copyCount;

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
        paperSize: dto.paperSize || 'A4',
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
        paperSize: dto.paperSize || 'A4',
        totalAmount,
        status: 'GENERATING',
      },
    });

    // Notify kiosk agent to render document via WeasyPrint / Headless Chromium
    this.printGateway.emitToKiosk(kiosk.deviceId, 'render_document_job', {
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
      customer,
      job: documentJob,
    };
  }

  /**
   * ২. রেন্ডার ট্রিগার করা
   */
  async triggerRender(jobId: string) {
    const job = await this.findById(jobId);
    const kiosk = await this.resolveKiosk(job.kioskId);

    await this.prisma.documentJob.update({
      where: { id: jobId },
      data: { status: 'GENERATING' },
    });

    this.printGateway.emitToKiosk(kiosk.deviceId, 'render_document_job', {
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
    };
  }

  /**
   * ৩. টোকেন দিয়ে জব খোঁজা
   */
  async findByToken(token: string) {
    const job = await this.prisma.documentJob.findUnique({
      where: { token: token.trim().toUpperCase() },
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
    const job = await this.findByToken(token);
    const kiosk = await this.resolveKiosk(dto.kioskId || job.kioskId);

    const relativePrintPath = job.outputFilePath;
    if (!relativePrintPath) {
      throw new BadRequestException(
        'ডকুমেন্টটি এখনও জেনারেট সম্পন্ন হয়নি বা প্রিন্ট PDF অনুপস্থিত',
      );
    }

    const absolutePrintPath = toStorageAbsolutePath(relativePrintPath);
    if (!fs.existsSync(absolutePrintPath)) {
      throw new BadRequestException(
        'ডকুমেন্ট PDF সার্ভারে খুঁজে পাওয়া যায়নি। পুনরায় জেনারেট করতে হবে।',
      );
    }

    const copyCount = Number(dto.copyCount) || job.copyCount || 1;
    const unitPrice = job.totalAmount / (job.copyCount * (job.pageCount || 1)) || (job.isColor ? 10 : 5);
    const reprintAmount = unitPrice * (job.pageCount || 1) * copyCount;

    const updatedJob = await this.prisma.documentJob.update({
      where: { token: job.token },
      data: {
        reprintCount: { increment: 1 },
        lastReprintAt: new Date(),
        status: 'PRINTING',
      },
    });

    const reprintLog = await this.prisma.reprintLog.create({
      data: {
        token: job.token,
        serviceType: 'DOCUMENT_SERVICE',
        jobId: job.id,
        kioskId: kiosk.deviceId,
        copyCount,
        amountPaid: reprintAmount,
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
        paymentStatus: 'COMPLETED',
        printStatus: 'PRINTING',
      },
    });

    this.printGateway.emitToKiosk(kiosk.deviceId, 'print_document_job', {
      jobId: job.id,
      orderId: reprintOrder.id,
      reprintLogId: reprintLog.id,
      token: job.token,
      filePath: relativePrintPath,
      absoluteFilePath: absolutePrintPath,
      pageCount: job.pageCount,
      copyCount,
      isColor: job.isColor,
      paperSize: job.paperSize,
    });

    this.printGateway.emitToKiosk(kiosk.deviceId, 'reprint_job', {
      type: 'document',
      jobId: job.id,
      orderId: reprintOrder.id,
      token: job.token,
      filePath: relativePrintPath,
      absoluteFilePath: absolutePrintPath,
      copyCount,
    });

    return {
      success: true,
      message: `${job.token} ডকুমেন্ট সফলভাবে রিপ্রিন্ট কিউতে পাঠানো হয়েছে`,
      reprintCount: updatedJob.reprintCount,
      orderId: reprintOrder.id,
      job: updatedJob,
    };
  }

  /**
   * ৬. ডকুমেন্ট টাইপ তালিকা
   */
  async getTypes() {
    return [
      {
        type: 'CV_RESUME',
        title: 'Professional CV / Resume',
        bengaliTitle: 'প্রফেশনাল জীবনবৃত্তান্ত / সিভি',
        description: 'আন্তর্জাতিক মানসম্মত এক বা দুই পাতার জব সিভি',
        defaultPricePerPage: 20,
      },
      {
        type: 'BIODATA',
        title: 'Marriage Biodata',
        bengaliTitle: 'বিবাহের বায়োডাটা (পাত্র / পাত্রী)',
        description: 'ইসলামিক ও আধুনিক ফরম্যাটে রঙিন আকর্ষণীয় বায়োডাটা',
        defaultPricePerPage: 30,
      },
      {
        type: 'LEGAL_DEED',
        title: 'Legal Deed / Agreement',
        bengaliTitle: 'আইনি চুক্তিপত্র / দলিলের বয়ান',
        description: '১০০/৩০০ টাকার স্ট্যাম্পের ফরম্যাট অনুসারে চুক্তিপত্র',
        defaultPricePerPage: 50,
      },
      {
        type: 'AFFIDAVIT',
        title: 'Court Affidavit',
        bengaliTitle: 'হলফনামা / এফিডেভিট',
        description: 'নাম পরিবর্তন, বয়স সংশোধন বা সত্যায়িত হলফনামা',
        defaultPricePerPage: 50,
      },
      {
        type: 'GENERAL_TYPING',
        title: 'General English / Bangla Typing',
        bengaliTitle: 'সাধারণ বাংলা ও ইংরেজি টাইপিং',
        description: 'আবেদনপত্র, দরখাস্ত বা প্রাতিষ্ঠানিক চিঠি',
        defaultPricePerPage: 15,
      },
      {
        type: 'GOVT_FORM',
        title: 'Government Forms Composition',
        bengaliTitle: 'সরকারি ফরম ও প্রত্যয়নপত্র',
        description: 'নাগরিক সনদ, প্রত্যয়ন ও সরকারি বিভিন্ন ফরম',
        defaultPricePerPage: 25,
      },
    ];
  }
}
