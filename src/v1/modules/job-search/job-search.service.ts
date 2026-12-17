import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { PhotoStudioService } from '../photo-studio/photo-studio.service';
import { DesignStudioService } from '../design-studio/design-studio.service';
import { DocumentStudioService } from '../document-studio/document-studio.service';
import { CustomerService } from '../customer/customer.service';
import {
  normalizeBdPhoneNumber,
  maskPhoneNumber,
} from '../../common/utils/phone.util';
import { ReprintUnifiedDto } from './dto/reprint-unified.dto';
import { OtpService } from './otp.service';
import { UnauthorizedException, Optional } from '@nestjs/common';

@Injectable()
export class JobSearchService {
  private readonly logger = new Logger(JobSearchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly photoStudioService: PhotoStudioService,
    private readonly designStudioService: DesignStudioService,
    private readonly documentStudioService: DocumentStudioService,
    private readonly customerService: CustomerService,
    @Optional() private readonly otp?: OtpService,
  ) {}

  /**
   * Unified Search Engine:
   * 1. Detects Token format (PH-YYYYMMDD-XXXX, DS-..., DC-...)
   * 2. Detects Phone number (English or Bengali digits)
   * 3. Fallback to Customer Name
   */
  async search(query: string, auth: { pin?: string; token?: string } = {}) {
    if (!query || typeof query !== 'string') {
      throw new BadRequestException('সার্চ কুয়েরি দেওয়া আবশ্যক');
    }

    const q = query.trim();

    // Check if query matches Token format: (PH|DS|DC|PR)-YYYYMMDD-XXXX
    const tokenRegex = /^(PH|DS|DC|PR)-\d{8}-[A-Za-z0-9]{4}$/i;
    if (tokenRegex.test(q)) {
      return this.searchByToken(q.toUpperCase());
    }

    // Check if query could be a token without strict format (e.g. user typed lowercase or prefix)
    if (q.startsWith('PH-') || q.startsWith('DS-') || q.startsWith('DC-')) {
      return this.searchByToken(q.toUpperCase());
    }

    // Try parsing as Phone Number
    try {
      const normalizedPhone = normalizeBdPhoneNumber(q);
      await this.requirePhoneAuth(normalizedPhone, auth);
      return await this.searchByPhone(normalizedPhone);
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      // Name search leaks customer data: disabled for public callers.
      throw new UnauthorizedException(
        'Phone number diye search korun PIN/OTP shoho, ba job token din');
    }
  }

  /** Phone history requires PIN (if set) or OTP-verified token. */
  private async requirePhoneAuth(phone: string, auth: { pin?: string; token?: string }) {
    if (auth.token && this.otp?.verifyToken(auth.token) === phone) return;
    const customer = await this.prisma.customer.findUnique({ where: { phone } });
    if (!customer) throw new NotFoundException('Customer not found');
    if (customer.pinHash && auth.pin) {
      await this.customerService.verifyCustomerPin(phone, auth.pin);
      return;
    }
    throw new UnauthorizedException(
      customer.pinHash
        ? 'PIN required: ?pin=XXXX or OTP token'
        : 'OTP verification required: POST /v1/search/otp/request');
  }

  /** Strip private fields from token-search payloads. */
  private sanitizeJob(job: any) {
    if (!job) return job;
    const { customer, order, ...rest } = job;
    for (const k of Object.keys(rest)) {
      if (/Path$/.test(k) || k === 'designData' || k === 'docData') delete rest[k];
    }
    return { ...rest,
      order: order ? { id: order.id, orderNumber: order.orderNumber,
        paymentStatus: order.paymentStatus, printStatus: order.printStatus,
        totalAmount: order.totalAmount, copyCount: order.copyCount } : null };
  }

  /**
   * Token-based Search
   */
  private async searchByToken(token: string) {
    const prefix = token.slice(0, 2).toUpperCase();

    if (prefix === 'PH') {
      const job = await this.prisma.photoJob.findUnique({
        where: { token },
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          order: true,
        },
      });
      if (job) {
        return {
          type: 'photo',
          token: job.token,
          serviceType: 'PHOTO_STUDIO',
          job: this.sanitizeJob(job),
          customer: job.customer ? { maskedPhone: maskPhoneNumber(job.customer.phone) } : null,
        };
      }
    }

    if (prefix === 'DS') {
      const job = await this.prisma.designJob.findUnique({
        where: { token },
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          order: true,
        },
      });
      if (job) {
        return {
          type: 'design',
          token: job.token,
          serviceType: 'DESIGN_STUDIO',
          job: this.sanitizeJob(job),
          customer: job.customer ? { maskedPhone: maskPhoneNumber(job.customer.phone) } : null,
        };
      }
    }

    if (prefix === 'DC') {
      const job = await this.prisma.documentJob.findUnique({
        where: { token },
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          order: true,
        },
      });
      if (job) {
        return {
          type: 'document',
          token: job.token,
          serviceType: 'DOCUMENT_SERVICE',
          job: this.sanitizeJob(job),
          customer: job.customer ? { maskedPhone: maskPhoneNumber(job.customer.phone) } : null,
        };
      }
    }

    // Check across all 3 tables as fallback
    const [photo, design, doc] = await Promise.all([
      this.prisma.photoJob.findUnique({ where: { token }, include: { customer: true, order: true } }),
      this.prisma.designJob.findUnique({ where: { token }, include: { customer: true, order: true } }),
      this.prisma.documentJob.findUnique({ where: { token }, include: { customer: true, order: true } }),
    ]);

    if (photo) return { type: 'photo', serviceType: 'PHOTO_STUDIO', job: this.sanitizeJob(photo) };
    if (design) return { type: 'design', serviceType: 'DESIGN_STUDIO', job: this.sanitizeJob(design) };
    if (doc) return { type: 'document', serviceType: 'DOCUMENT_SERVICE', job: this.sanitizeJob(doc) };

    throw new NotFoundException(`টোকেন (${token}) দিয়ে কোনো জব পাওয়া যায়নি`);
  }

  /**
   * Phone Number Search
   */
  private async searchByPhone(phone: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { phone },
      include: {
        photoJobs: {
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
        designJobs: {
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
        documentJobs: {
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
      },
    });

    if (!customer) {
      throw new NotFoundException(
        `ফোন নম্বর (${phone}) দিয়ে কোনো কাস্টমার বা জব পাওয়া যায়নি`,
      );
    }

    const { pinHash: _omit, ...safeCustomer } = customer as any;
    return {
      type: 'customer',
      customer: { ...safeCustomer, maskedPhone: maskPhoneNumber(customer.phone) },
    };
  }

  /**
   * Name-based Fallback Search
   */
  private async searchByName(nameQuery: string) {
    const customers = await this.prisma.customer.findMany({
      where: {
        name: { contains: nameQuery, mode: 'insensitive' },
      },
      take: 10,
      include: {
        photoJobs: { orderBy: { createdAt: 'desc' }, take: 5 },
        designJobs: { orderBy: { createdAt: 'desc' }, take: 5 },
        documentJobs: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    });

    if (!customers || customers.length === 0) {
      throw new NotFoundException(
        `সার্চ কোয়েরি "${nameQuery}" এর কোনো ফলাফল পাওয়া যায়নি`,
      );
    }

    return {
      type: 'customer_list',
      results: customers.map((c) => ({
        ...c,
        maskedPhone: maskPhoneNumber(c.phone),
      })),
    };
  }

  /**
   * Unified Reprint: Handles any token (PH, DS, DC) automatically
   */
  async reprint(dto: ReprintUnifiedDto) {
    const token = dto.token.trim().toUpperCase();
    const prefix = token.slice(0, 2);

    if (prefix === 'PH') {
      return this.photoStudioService.reprint(token, {
        kioskId: dto.kioskId,
        copyCount: dto.copyCount,
        paperType: (dto.paperType as any) || undefined,
        printerName: dto.printerName,
      });
    }

    if (prefix === 'DS') {
      return this.designStudioService.reprint(token, {
        kioskId: dto.kioskId,
        copyCount: dto.copyCount,
      });
    }

    if (prefix === 'DC') {
      return this.documentStudioService.reprint(token, {
        kioskId: dto.kioskId,
        copyCount: dto.copyCount,
      });
    }

    // Try finding in which table the token exists
    const [photo, design, doc] = await Promise.all([
      this.prisma.photoJob.findUnique({ where: { token } }),
      this.prisma.designJob.findUnique({ where: { token } }),
      this.prisma.documentJob.findUnique({ where: { token } }),
    ]);

    if (photo) {
      return this.photoStudioService.reprint(token, {
        kioskId: dto.kioskId,
        copyCount: dto.copyCount,
        printerName: dto.printerName,
      });
    }

    if (design) {
      return this.designStudioService.reprint(token, {
        kioskId: dto.kioskId,
        copyCount: dto.copyCount,
      });
    }

    if (doc) {
      return this.documentStudioService.reprint(token, {
        kioskId: dto.kioskId,
        copyCount: dto.copyCount,
      });
    }

    throw new NotFoundException(`টোকেন (${token}) দিয়ে কোনো জব পাওয়া যায়নি`);
  }
}
