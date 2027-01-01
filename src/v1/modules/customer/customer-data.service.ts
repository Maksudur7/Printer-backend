import {
  BadGatewayException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { StorageService } from '../../shared/storage/storage.service';
import { maskPhoneNumber, normalizeBdPhoneNumber } from '../../common/utils/phone.util';
import { CustomerService } from './customer.service';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Shared artwork: never a customer's own file, whatever a job points at. */
const SHARED_FILES = /^(uploads\/)?(templates\/assets|suits)\//;

/**
 * "What do you keep about me?" and "delete it now", as the privacy page
 * promises. Files, phone number and everything typed go; order numbers,
 * dates and amounts stay, because the shop's accounts need them.
 */
@Injectable()
export class CustomerDataService {
  private readonly logger = new Logger(CustomerDataService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly customers: CustomerService,
  ) {}

  /** A short answer for the admin screen. */
  async summary(rawPhone: string) {
    const phone = normalizeBdPhoneNumber(rawPhone);
    let customer = await this.prisma.customer.findUnique({ where: { phone } });
    if (!customer) {
      // Older file orders carry only the number.
      if (!(await this.prisma.order.count({ where: { userPhone: phone } }))) {
        throw new NotFoundException('এই নম্বরের কোনো তথ্য আমাদের কাছে নেই');
      }
      const { id } = await this.customers.findOrCreate(phone);
      customer = await this.prisma.customer.findUniqueOrThrow({ where: { id } });
    }
    const mine = this.ordersOf(customer);
    const [orders, span, files, running] = await Promise.all([
      this.prisma.order.count({ where: mine }),
      this.prisma.order.aggregate({ where: mine, _min: { createdAt: true }, _max: { createdAt: true } }),
      this.filesOf(customer),
      this.running(mine),
    ]);
    return {
      id: customer.id,
      name: customer.name,
      maskedPhone: maskPhoneNumber(phone),
      orders,
      files: files.length,
      firstOrderAt: span._min.createdAt,
      lastOrderAt: span._max.createdAt,
      runningOrders: running,
    };
  }

  async erase(id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('এই গ্রাহকের তথ্য আগেই মুছে ফেলা হয়েছে');
    const mine = this.ordersOf(customer);
    const running = await this.running(mine);
    if (running.length) {
      throw new ConflictException(
        `অর্ডার ${running.map((n) => `#${n}`).join(', ')} এখনো শেষ হয়নি। কাজ বা টাকা ফেরত শেষ হলে মুছুন।`,
      );
    }

    // Files first: if one cannot be deleted its path is still on record, and
    // pressing the button again carries on.
    const files = await this.filesOf(customer);
    const failed: string[] = [];
    for (const key of files) {
      await this.storage.deleteFile(key).catch((err: Error) => {
        failed.push(key);
        this.logger.error(`Could not delete ${key}: ${err.message}`);
      });
    }
    if (failed.length) {
      throw new BadGatewayException(`${failed.length}টি ফাইল মোছা যায়নি। একটু পরে আবার চেষ্টা করুন।`);
    }

    const orderIds = (await this.prisma.order.findMany({ where: mine, select: { id: true } })).map((o) => o.id);
    const jobs = { OR: [{ customerId: id }, { orderId: { in: orderIds } }] };
    const gone = { erased: true };
    await this.prisma.$transaction([
      this.prisma.photoJob.updateMany({
        where: jobs,
        data: { processedImagePath: null, sheetImagePath: null, thumbnailPath: null, restoreImagePath: null },
      }),
      this.prisma.designJob.updateMany({
        where: jobs, data: { designData: gone, printFilePath: null, previewImagePath: null },
      }),
      this.prisma.documentJob.updateMany({
        where: jobs, data: { docData: gone, inputDataPath: null, outputFilePath: null, previewImagePath: null },
      }),
      // A customer's photo sits inside the frozen page of a template order.
      this.prisma.$executeRaw`UPDATE "TemplateJob" SET "templateSnapshot" = "templateSnapshot" - 'body'
        WHERE "customerId" = ${id} OR "orderId" = ANY(${orderIds})`,
      this.prisma.templateJob.updateMany({
        where: jobs, data: { values: gone, outputFilePath: null, previewImagePath: null },
      }),
      this.prisma.printJob.updateMany({ where: { orderId: { in: orderIds } }, data: { payload: Prisma.DbNull } }),
      this.prisma.orderIssue.updateMany({ where: { orderId: { in: orderIds } }, data: { note: null } }),
      this.prisma.order.updateMany({
        where: { id: { in: orderIds } },
        data: { userPhone: null, userEmail: null, fileName: null, filePath: null, fileUrl: null },
      }),
      this.prisma.otpCode.deleteMany({ where: { phone: customer.phone } }),
      this.prisma.customer.delete({ where: { id } }),
    ]);
    this.logger.log(`Customer ${id} erased: ${files.length} files, ${orderIds.length} orders kept without details`);
    return { success: true, deletedFiles: files.length, keptOrders: orderIds.length };
  }

  private ordersOf(customer: { id: string; phone: string }): Prisma.OrderWhereInput {
    return { OR: [{ customerId: customer.id }, { userPhone: customer.phone }] };
  }

  /** Orders somebody is still waiting for: printing, paying or a refund. */
  private async running(mine: Prisma.OrderWhereInput): Promise<number[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        AND: [mine, {
          OR: [
            { paymentStatus: 'COMPLETED', printStatus: { in: ['WAITING_FOR_PAYMENT', 'QUEUED', 'PRINTING'] } },
            {
              paymentStatus: { in: ['PENDING', 'PARTIAL'] }, printStatus: 'WAITING_FOR_PAYMENT',
              createdAt: { gte: new Date(Date.now() - DAY_MS) },
            },
            { refundRequests: { some: { status: { in: ['REQUESTED', 'APPROVED', 'PROCESSING', 'MANUAL'] } } } },
          ],
        }],
      },
      select: { orderNumber: true },
      orderBy: { orderNumber: 'asc' },
      take: 5,
    });
    return rows.map((r) => r.orderNumber);
  }

  private async filesOf(customer: { id: string; phone: string }): Promise<string[]> {
    const mine = this.ordersOf(customer);
    const jobs = { OR: [{ customerId: customer.id }, { order: mine }] };
    const rows = await Promise.all([
      this.prisma.order.findMany({ where: mine, select: { filePath: true } }),
      this.prisma.photoJob.findMany({
        where: jobs,
        select: {
          originalImagePath: true, processedImagePath: true, sheetImagePath: true,
          thumbnailPath: true, restoreImagePath: true,
        },
      }),
      this.prisma.designJob.findMany({ where: jobs, select: { printFilePath: true, previewImagePath: true } }),
      this.prisma.documentJob.findMany({
        where: jobs, select: { inputDataPath: true, outputFilePath: true, previewImagePath: true },
      }),
      this.prisma.templateJob.findMany({ where: jobs, select: { outputFilePath: true, previewImagePath: true } }),
    ]);
    const keys = rows.flat().flatMap((row) => Object.values(row) as (string | null)[]);
    return [...new Set(keys)].filter((k): k is string =>
      !!k && !SHARED_FILES.test(k) && this.storage.fileExists(k));
  }
}
