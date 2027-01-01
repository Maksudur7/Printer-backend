import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { addMoney } from '../../common/money';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import {
  normalizeBdPhoneNumber,
  hashCustomerPin,
  verifyCustomerPin,
  maskPhoneNumber,
} from '../../common/utils/phone.util';

@Injectable()
export class CustomerService {
  private readonly logger = new Logger(CustomerService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Find existing customer or create a new one based on normalized phone number.
   */
  async findOrCreate(
    rawPhone: string,
    name?: string,
    email?: string,
    pin?: string,
  ) {
    const normalized = normalizeBdPhoneNumber(rawPhone);
    // Never overwrite an existing PIN via public upsert (account takeover).
    const existing = await this.prisma.customer.findUnique({ where: { phone: normalized } });
    let pinHash: string | undefined = undefined;
    // PIN is set only when the customer is first created. Allowing a
    // public upsert to set a PIN on an existing (PIN-less) customer
    // would let anyone lock the real owner out of phone search.
    if (pin && !existing) {
      pinHash = await hashCustomerPin(pin);
    }

    const customer = await this.prisma.customer.upsert({
      where: { phone: normalized },
      update: {
        lastVisitAt: new Date(),
        // Public callers must not overwrite an existing customer's
        // name/email by phone number alone; fill blanks only.
        ...(name && !existing?.name ? { name } : {}),
        ...(email && !existing?.email ? { email } : {}),
      },
      create: {
        phone: normalized,
        name: name || null,
        email: email || null,
        pinHash: pinHash || null,
        lastVisitAt: new Date(),
      },
    });
    const { pinHash: _omit, ...publicCustomer } = customer as any;
    return publicCustomer;
  }

  /**
   * Public registration. Anyone can type any phone number here, so the
   * answer is only an id and an existing record is left untouched.
   */
  async create(dto: CreateCustomerDto): Promise<{ id: string }> {
    const phone = normalizeBdPhoneNumber(dto.phone);
    const existing = await this.prisma.customer.findUnique({ where: { phone } });
    if (existing) return { id: existing.id };
    const { id } = await this.findOrCreate(dto.phone, dto.name, dto.email, dto.pin);
    return { id };
  }

  /**
   * Search customer by phone number and include latest jobs
   */
  async searchByPhone(rawPhone: string) {
    const normalized = normalizeBdPhoneNumber(rawPhone);

    const customer = await this.prisma.customer.findUnique({
      where: { phone: normalized },
      include: {
        photoJobs: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            token: true,
            status: true,
            thumbnailPath: true,
            processedImagePath: true,
            layoutPreset: true,
            copyCount: true,
            totalAmount: true,
            createdAt: true,
            reprintCount: true,
            lastReprintAt: true,
          },
        },
        designJobs: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            token: true,
            status: true,
            templateName: true,
            serviceType: true,
            previewImagePath: true,
            copyCount: true,
            totalAmount: true,
            createdAt: true,
            reprintCount: true,
            lastReprintAt: true,
          },
        },
        documentJobs: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            token: true,
            status: true,
            docType: true,
            outputFilePath: true,
            copyCount: true,
            totalAmount: true,
            createdAt: true,
            reprintCount: true,
            lastReprintAt: true,
          },
        },
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            id: true,
            orderNumber: true,
            serviceType: true,
            paymentStatus: true,
            printStatus: true,
            totalAmount: true,
            createdAt: true,
          },
        },
      },
    });

    if (!customer) {
      throw new NotFoundException(`Phone ${rawPhone} দিয়ে কোনো কাস্টমার পাওয়া যায়নি`);
    }

    const { pinHash: _omit, ...publicCustomer } = customer as any;
    return { ...publicCustomer, maskedPhone: maskPhoneNumber(customer.phone) };
  }

  /**
   * Find single customer by internal ID
   */
  async findById(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
    });

    if (!customer) {
      throw new NotFoundException(`Customer ID ${id} পাওয়া যায়নি`);
    }

    const { pinHash: _omit, ...publicCustomer } = customer as any;
    return { ...publicCustomer, maskedPhone: maskPhoneNumber(customer.phone) };
  }

  /**
   * Get all jobs belonging to a customer
   */
  async getCustomerJobs(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        photoJobs: { orderBy: { createdAt: 'desc' } },
        designJobs: { orderBy: { createdAt: 'desc' } },
        documentJobs: { orderBy: { createdAt: 'desc' } },
        orders: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });

    if (!customer) {
      throw new NotFoundException(`Customer ID ${id} পাওয়া যায়নি`);
    }

    return {
      customerId: customer.id,
      phone: customer.phone,
      maskedPhone: maskPhoneNumber(customer.phone),
      name: customer.name,
      totalJobs: customer.totalJobs,
      photoJobs: customer.photoJobs,
      designJobs: customer.designJobs,
      documentJobs: customer.documentJobs,
      orders: customer.orders,
    };
  }

  /**
   * Paginated history for a customer
   */
  async getCustomerHistory(
    id: string,
    page: number = 1,
    limit: number = 10,
    serviceType?: string,
  ) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) {
      throw new NotFoundException(`Customer ID ${id} পাওয়া যায়নি`);
    }

    const take = Math.max(1, Math.min(50, Number(limit) || 10));
    const skip = Math.max(0, (Number(page) || 1) - 1) * take;

    // Fetch unified list or service-filtered list
    const [photoJobs, designJobs, documentJobs, orders] = await Promise.all([
      (!serviceType || serviceType === 'PHOTO_STUDIO')
        ? this.prisma.photoJob.findMany({
            where: { customerId: id },
            orderBy: { createdAt: 'desc' },
            take,
            skip,
          })
        : [],
      (!serviceType || serviceType === 'DESIGN_STUDIO')
        ? this.prisma.designJob.findMany({
            where: { customerId: id },
            orderBy: { createdAt: 'desc' },
            take,
            skip,
          })
        : [],
      (!serviceType || serviceType === 'DOCUMENT_SERVICE')
        ? this.prisma.documentJob.findMany({
            where: { customerId: id },
            orderBy: { createdAt: 'desc' },
            take,
            skip,
          })
        : [],
      (!serviceType || serviceType === 'GENERAL_PRINT')
        ? this.prisma.order.findMany({
            where: { customerId: id },
            orderBy: { createdAt: 'desc' },
            take,
            skip,
          })
        : [],
    ]);

    const combined = [
      ...photoJobs.map((j) => ({ ...j, itemType: 'photo' })),
      ...designJobs.map((j) => ({ ...j, itemType: 'design' })),
      ...documentJobs.map((j) => ({ ...j, itemType: 'document' })),
      ...orders.map((o) => ({ ...o, itemType: 'order' })),
    ].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return {
      customerId: id,
      phone: customer.phone,
      name: customer.name,
      page: Number(page) || 1,
      limit: take,
      totalItems: combined.length,
      items: combined.slice(0, take),
    };
  }

  /**
   * Verify optional customer PIN
   */
  async verifyCustomerPin(phone: string, pin: string): Promise<boolean> {
    const normalized = normalizeBdPhoneNumber(phone);
    const customer = await this.prisma.customer.findUnique({
      where: { phone: normalized },
    });

    if (!customer) throw new NotFoundException('কাস্টমার পাওয়া যায়নি');
    if (!customer.pinHash) return false; // no PIN set != verified
    if (!pin || !/^\d{4}$/.test(String(pin))) return false;

    const isValid = await verifyCustomerPin(pin, customer.pinHash);
    if (!isValid) {
      throw new UnauthorizedException('ভুল পিন নম্বর');
    }
    return true;
  }

  /**
   * GDPR-like customer full data export
   */
  async exportCustomerData(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        photoJobs: {
          orderBy: { createdAt: 'desc' },
        },
        designJobs: {
          orderBy: { createdAt: 'desc' },
        },
        documentJobs: {
          orderBy: { createdAt: 'desc' },
        },
        templateJobs: {
          orderBy: { createdAt: 'desc' },
        },
        orders: {
          orderBy: { createdAt: 'desc' },
          include: { payments: true },
        },
      },
    });

    if (!customer) {
      throw new NotFoundException(`Customer ID ${id} পাওয়া যায়নি`);
    }

    return {
      exportedAt: new Date().toISOString(),
      compliance: 'Personal Data Protection & Privacy Export (GDPR-like)',
      customer: {
        id: customer.id,
        phone: customer.phone,
        name: customer.name,
        email: customer.email,
        totalJobs: customer.totalJobs,
        totalSpent: addMoney(...customer.orders
          .filter((o) => o.paymentStatus === 'COMPLETED').map((o) => o.paidAmount)),
        lastVisitAt: customer.lastVisitAt,
        createdAt: customer.createdAt,
      },
      summary: {
        totalPhotoJobs: customer.photoJobs.length,
        totalDesignJobs: customer.designJobs.length,
        totalDocumentJobs: customer.documentJobs.length,
        totalTemplateJobs: customer.templateJobs.length,
        totalOrders: customer.orders.length,
      },
      jobs: {
        photoJobs: customer.photoJobs.map((j) => ({
          token: j.token,
          layoutPreset: j.layoutPreset,
          paperType: j.paperType,
          copyCount: j.copyCount,
          totalAmount: j.totalAmount,
          status: j.status,
          createdAt: j.createdAt,
          reprintCount: j.reprintCount,
          hasProcessedImage: !!j.processedImagePath,
          hasThumbnail: !!j.thumbnailPath,
        })),
        designJobs: customer.designJobs.map((j) => ({
          token: j.token,
          templateName: j.templateName,
          serviceType: j.serviceType,
          copyCount: j.copyCount,
          totalAmount: j.totalAmount,
          status: j.status,
          createdAt: j.createdAt,
          reprintCount: j.reprintCount,
          hasPrintFile: !!j.printFilePath,
          details: j.designData,
        })),
        documentJobs: customer.documentJobs.map((j) => ({
          token: j.token,
          docType: j.docType,
          copyCount: j.copyCount,
          totalAmount: j.totalAmount,
          status: j.status,
          createdAt: j.createdAt,
          reprintCount: j.reprintCount,
          hasOutputFile: !!j.outputFilePath,
          details: j.docData,
        })),
        templateJobs: customer.templateJobs.map((j) => ({
          token: j.token,
          templateTitle: j.templateTitle,
          copyCount: j.copyCount,
          totalAmount: j.totalAmount,
          status: j.status,
          createdAt: j.createdAt,
          reprintCount: j.reprintCount,
          hasOutputFile: !!j.outputFilePath,
          details: j.values,
        })),
      },
      orders: customer.orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        serviceType: o.serviceType,
        fileName: o.fileName,
        totalAmount: o.totalAmount,
        paidAmount: o.paidAmount,
        paymentStatus: o.paymentStatus,
        printStatus: o.printStatus,
        createdAt: o.createdAt,
        payments: o.payments.map((p) => ({
          amount: p.amount,
          method: p.method,
          transactionId: p.transactionId,
          createdAt: p.createdAt,
        })),
      })),
    };
  }
}
