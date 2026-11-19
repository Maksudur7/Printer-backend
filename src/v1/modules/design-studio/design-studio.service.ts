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
import { CreateDesignJobDto } from './dto/create-design-job.dto';
import { ReprintDesignJobDto } from './dto/reprint-design-job.dto';
import * as fs from 'fs';

@Injectable()
export class DesignStudioService {
  private readonly logger = new Logger(DesignStudioService.name);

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
   * ১. নতুন ডিজাইন জব তৈরি
   */
  async createDesignJob(dto: CreateDesignJobDto) {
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

    const copyCount = Number(dto.copyCount) || 100;
    const unitPrice = Number(dto.unitPrice) || 2.5;
    const totalAmount = unitPrice * copyCount;

    // Create Order for billing
    const order = await this.prisma.order.create({
      data: {
        kioskId: kiosk.deviceId,
        customerId: customer?.id ?? null,
        serviceType: 'DESIGN_STUDIO',
        fileName: `${dto.templateName}-${token}`,
        copyCount,
        isColor: true,
        paperSize: dto.paperSize || 'A4',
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
        paperSize: dto.paperSize || 'A4',
        isDoubleSide: !!dto.isDoubleSide,
        copyCount,
        unitPrice,
        totalAmount,
        status: 'RENDERING',
      },
    });

    // Notify kiosk to render high-res PDF
    this.printGateway.emitToKiosk(kiosk.deviceId, 'render_design_job', {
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
      customer,
      job: designJob,
    };
  }

  /**
   * ২. রেন্ডার ট্রিগার করা
   */
  async triggerRender(jobId: string) {
    const job = await this.findById(jobId);
    const kiosk = await this.resolveKiosk(job.kioskId);

    await this.prisma.designJob.update({
      where: { id: jobId },
      data: { status: 'RENDERING' },
    });

    this.printGateway.emitToKiosk(kiosk.deviceId, 'render_design_job', {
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
    };
  }

  /**
   * ৩. টোকেন দিয়ে জব খোঁজা
   */
  async findByToken(token: string) {
    const job = await this.prisma.designJob.findUnique({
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
    const job = await this.findByToken(token);
    const kiosk = await this.resolveKiosk(dto.kioskId || job.kioskId);

    const relativePrintPath = job.printFilePath;
    if (!relativePrintPath) {
      throw new BadRequestException(
        'ডিজাইনটি এখনও রেন্ডার সম্পন্ন হয়নি বা প্রিন্ট ফাইল অনুপস্থিত',
      );
    }

    const absolutePrintPath = toStorageAbsolutePath(relativePrintPath);
    if (!fs.existsSync(absolutePrintPath)) {
      throw new BadRequestException(
        'প্রিন্ট PDF সার্ভারে খুঁজে পাওয়া যায়নি। পুনরায় রেন্ডার করতে হবে।',
      );
    }

    const copyCount = Number(dto.copyCount) || job.copyCount || 100;
    const reprintAmount = (job.unitPrice || 2.5) * copyCount;

    const updatedJob = await this.prisma.designJob.update({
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
        serviceType: 'DESIGN_STUDIO',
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
        fileName: `Reprint-${job.token}`,
        copyCount,
        isColor: true,
        paperSize: job.paperSize,
        totalAmount: reprintAmount,
        paymentStatus: 'COMPLETED',
        printStatus: 'PRINTING',
      },
    });

    this.printGateway.emitToKiosk(kiosk.deviceId, 'print_design_job', {
      jobId: job.id,
      orderId: reprintOrder.id,
      reprintLogId: reprintLog.id,
      token: job.token,
      filePath: relativePrintPath,
      absoluteFilePath: absolutePrintPath,
      copyCount,
      isDoubleSide: job.isDoubleSide,
      paperSize: job.paperSize,
    });

    this.printGateway.emitToKiosk(kiosk.deviceId, 'reprint_job', {
      type: 'design',
      jobId: job.id,
      orderId: reprintOrder.id,
      token: job.token,
      filePath: relativePrintPath,
      absoluteFilePath: absolutePrintPath,
      copyCount,
    });

    return {
      success: true,
      message: `${job.token} ডিজাইন সফলভাবে রিপ্রিন্ট কিউতে পাঠানো হয়েছে`,
      reprintCount: updatedJob.reprintCount,
      orderId: reprintOrder.id,
      job: updatedJob,
    };
  }

  /**
   * ৬. ডিজাইন টেমপ্লেট ক্যাটালগ
   */
  async getTemplates() {
    return [
      {
        id: 'ocean-luxury-card',
        name: 'Ocean Luxury Visiting Card',
        category: 'VISITING_CARD',
        serviceType: 'VISITING_CARD',
        thumbnailUrl: '/templates/cards/ocean-luxury.png',
        dimensions: { width: 3.5, height: 2, unit: 'inch', dpi: 300 },
        defaultPrice: 250,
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
        defaultPrice: 250,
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
        defaultPrice: 60,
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
        defaultPrice: 80,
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
        defaultPrice: 450,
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
        defaultPrice: 150,
        minQuantity: 50,
        fields: [
          { key: 'shopName', label: 'দোকানের নাম', type: 'text' },
          { key: 'proprietor', label: 'প্রোপাইটর', type: 'text' },
          { key: 'address', label: 'ঠিকানা', type: 'text' },
          { key: 'phone', label: 'মোবাইল', type: 'text' },
        ],
      },
    ];
  }
}
