import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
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
    let pinHash: string | undefined = undefined;
    if (pin) {
      pinHash = await hashCustomerPin(pin);
    }

    return this.prisma.customer.upsert({
      where: { phone: normalized },
      update: {
        lastVisitAt: new Date(),
        ...(name ? { name } : {}),
        ...(email ? { email } : {}),
        ...(pinHash ? { pinHash } : {}),
      },
      create: {
        phone: normalized,
        name: name || null,
        email: email || null,
        pinHash: pinHash || null,
        lastVisitAt: new Date(),
      },
    });
  }

  /**
   * Register a new customer or update existing details
   */
  async create(dto: CreateCustomerDto) {
    return this.findOrCreate(dto.phone, dto.name, dto.email, dto.pin);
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

    return {
      ...customer,
      maskedPhone: maskPhoneNumber(customer.phone),
    };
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

    return {
      ...customer,
      maskedPhone: maskPhoneNumber(customer.phone),
    };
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
    if (!customer.pinHash) return true; // PIN set na thakle pass

    const isValid = await verifyCustomerPin(pin, customer.pinHash);
    if (!isValid) {
      throw new UnauthorizedException('ভুল পিন নম্বর');
    }
    return true;
  }
}
