import {
  BadRequestException,
  Optional,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { UpdateOrderDto } from './dto/update-order.dto';
import { PrintGateway } from '../print-gateway/print.gateway';
import { PDFDocument } from 'pdf-lib';
import * as fs from 'fs';
import { Order, PaymentStatus, PrintStatus, Printer } from '@prisma/client';
import { StorageService } from '../../shared/storage/storage.service';
import {
  convertHeicFileInPlace,
  isHeicUpload,
  sniffImageFormat,
} from '../../common/utils/image-upload.util';
import 'multer';
import { assertServiceEnabled } from '../config/app-config';
import { selectPrinterForRole } from '../config/shop-config';
import {
  UPLOAD_PAPERS,
  loadPrintOptions,
  printRefusal,
} from '../config/print-options';
import { photoPrintFile } from '../photo-studio/photo-print-file';
import { findFileOwnerKioskId } from '../../shared/storage/file-ownership';
import { tryNormalizeBdPhoneNumber } from '../../common/utils/phone.util';
import { CustomerService } from '../customer/customer.service';
import { mulQty } from '../../common/money';
import { MAX_ORDER_BYTES, preparePrintFile } from './print-document';
import { wordToPdf } from './word-to-pdf';

export interface CreateOrderInput {
  kioskId: string;
  userId?: string;
  userEmail?: string;
  userPhone?: string;
  pageCount?: string | number;
  copyCount?: string | number;
  isColor?: string | boolean;
  isDuplex?: string | boolean;
  orientation?: string;
  paperSize?: string;
  fitMode?: string;
  /** "1-3, 5": print only these pages of a single PDF. */
  pages?: string;
  [key: string]: any;
}

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly printGateway: PrintGateway,
    @Optional() private readonly storage?: StorageService,
    @Optional() private readonly customers?: CustomerService,
  ) {}

  /** Signed, shop-scoped download URL for dispatch; never public. */
  private signedFileUrl(filePath?: string | null, kioskId?: string | null): string | null {
    if (!filePath || !this.storage) return null;
    const clean = String(filePath).replace(/\\/g, '/')
      .replace(/^.*\/uploads\//, '').replace(/^\.?\/?uploads\//, '');
    return this.storage.getSignedUrl(clean, 6 * 3600, kioskId);
  }

  /**
   * Cross-shop download guard for GET /v1/order/download/:filename.
   * Admins may fetch any file; an authenticated kiosk only files
   * referenced by its own shop's orders/jobs. Orphan/ambiguous
   * filenames are denied to kiosks (a guessed filename is not proof
   * of ownership).
   */
  async assertDownloadAllowed(
    filename: string,
    auth: { kioskDeviceId?: string | null; isAdmin?: boolean },
  ): Promise<void> {
    if (auth.isAdmin) return;
    if (!auth.kioskDeviceId) {
      throw new ForbiddenException('Kiosk authentication required');
    }
    const owner = await findFileOwnerKioskId(this.prisma, filename);
    if (owner !== auth.kioskDeviceId) {
      throw new ForbiddenException('File belongs to another shop');
    }
  }

  /**
   * Helper to select the appropriate printer (Color vs BW)
   */
  private selectPrinter(
    printers: Printer[] | undefined,
    isColor: boolean,
  ): Printer | null {
    // Admin routing first: role (bw/color) -> admin default ->
    // agent default -> capability (see selectPrinterForRole).
    return selectPrinterForRole(printers as any[], 'upload', isColor);
  }

  /** Only for a known shop that takes file prints right now. */
  async wordToPdf(
    file: Express.Multer.File | undefined,
    kioskId?: string,
  ): Promise<Buffer> {
    if (!file?.buffer?.length) throw new BadRequestException('No file uploaded');
    const deviceId = String(kioskId || '').trim();
    const kiosk = deviceId
      ? await this.prisma.kiosk.findUnique({ where: { deviceId } }) : null;
    if (!kiosk) throw new BadRequestException('Kiosk not found');
    await assertServiceEnabled(this.prisma, 'upload', deviceId);
    return wordToPdf(file.buffer);
  }

  /**
   * One order from one or more files. Multer has already written them to
   * disk, so a refused order must not leave any behind, and once several
   * are joined only the joined file is kept.
   */
  async createOrder(
    data: CreateOrderInput,
    file?: Express.Multer.File,
    extraFiles: Express.Multer.File[] = [],
  ): Promise<Order> {
    const discard = (f?: Express.Multer.File) =>
      f?.path ? fs.promises.unlink(f.path).catch(() => null) : null;
    try {
      return await this.placeOrder(data, file, extraFiles);
    } catch (err) {
      await discard(file);
      throw err;
    } finally {
      await Promise.all(extraFiles.map(discard));
    }
  }

  private async placeOrder(
    data: CreateOrderInput,
    file: Express.Multer.File | undefined,
    extraFiles: Express.Multer.File[],
  ): Promise<Order> {
    if (!file) {
      throw new BadRequestException(
        'No file uploaded. Please select a file with key "file"',
      );
    }
    // Admin service switch: upload-print off -> reject before storing.
    const appConfig = await assertServiceEnabled(this.prisma, 'upload', data.kioskId)
      .catch((err) => {
        if (file.path) fs.promises.unlink(file.path).catch(() => null);
        throw err;
      });

    // ১. কিওস্ক আছে কি না চেক করো (Foreign Key Error এড়াতে)
    const rawKioskId = (data.kioskId || '').toString().trim();
    this.logger.log(`[ORDER] Creating order for Kiosk: "${rawKioskId}"`);

    const kiosk = await this.prisma.kiosk.findUnique({
      where: { deviceId: rawKioskId },
    });

    if (!kiosk) {
      this.logger.error(`Kiosk not found in DB: "${rawKioskId}"`);
      // Multer already wrote the upload: don't leave orphan files
      // behind for rejected orders (disk-fill via repeated uploads).
      if (file.path) fs.promises.unlink(file.path).catch(() => null);
      throw new BadRequestException(
        `Invalid Kiosk ID: "${rawKioskId}". Please ensure the Kiosk is registered.`,
      );
    }

    // A Word file has no fixed page count, so neither the price nor the
    // print could be trusted: the upload page sends it as PDF (wordToPdf).
    const everyFile = [file, ...extraFiles];
    if (everyFile.some((f) => !/^(application\/pdf|image\/.+)$/i.test(f.mimetype || '')
      && !isHeicUpload(f))) {
      throw new BadRequestException(
        'Word ফাইল সরাসরি প্রিন্ট করা যায় না। PDF হিসেবে সেভ করে আবার দিন।');
    }
    if (extraFiles.length &&
        everyFile.reduce((sum, f) => sum + (f.size || 0), 0) > MAX_ORDER_BYTES) {
      throw new BadRequestException('সব ফাইল মিলিয়ে ৫০ MB এর বেশি হতে পারবে না।');
    }

    // HEIC/HEIF (iPhone): convert to JPEG before anything is stored or
    // priced. On failure this deletes the upload and throws 415
    // HEIC_CONVERSION_UNAVAILABLE — never store an unprintable HEIC.
    for (const f of everyFile) await convertHeicFileInPlace(f);
    await preparePrintFile(file, extraFiles, data.pages);

    // Image uploads must really be images (mimetype is client-claimed).
    if (String(file.mimetype || '').startsWith('image/')) {
      let head: Buffer | null = file.buffer
        ? file.buffer.subarray(0, 64)
        : null;
      if (!head && file.path && fs.existsSync(file.path)) {
        head = Buffer.alloc(64);
        const fd = fs.openSync(file.path, 'r');
        try {
          head = head.subarray(0, fs.readSync(fd, head, 0, 64, 0));
        } finally {
          fs.closeSync(fd);
        }
      }
      if (!sniffImageFormat(head)) {
        if (file.path) fs.promises.unlink(file.path).catch(() => null);
        throw new BadRequestException(
          'Image file could not be read (corrupt or unsupported format)');
      }
    }

    let pageCount =
      typeof data.pageCount === 'number'
        ? data.pageCount
        : parseInt(String(data.pageCount || '1'), 10) || 1;

    // ২. PDF পেজ কাউন্ট (Vercel-এ ফাইল পাথ হ্যান্ডেল করা)
    if (file.mimetype === 'application/pdf') {
      try {
        let dataBuffer: Buffer | null = null;
        if (file.path && fs.existsSync(file.path)) {
          dataBuffer = fs.readFileSync(file.path);
        } else if (file.buffer) {
          dataBuffer = file.buffer;
        }

        if (dataBuffer) {
          const pdfDoc = await PDFDocument.load(dataBuffer);
          pageCount = pdfDoc.getPageCount();
        }
      } catch {
        // Never trust the client-supplied pageCount for a PDF we
        // cannot parse (price manipulation / unprintable file).
        if (file.path) fs.promises.unlink(file.path).catch(() => null);
        throw new BadRequestException(
          'PDF file could not be read (corrupt or password-protected)',
        );
      }
    } else if (String(file.mimetype || '').startsWith('image/')) {
      pageCount = 1; // an image is one page, whatever the client says
    }
    pageCount = Math.min(10000, Math.max(1, Math.floor(pageCount) || 1));

    const isColor =
      typeof data.isColor === 'boolean'
        ? data.isColor
        : String(data.isColor).toLowerCase() === 'true';

    const copyCount = Math.min(1000, Math.max(1,
      Math.floor(typeof data.copyCount === 'number'
        ? data.copyCount
        : parseInt(String(data.copyCount || '1'), 10) || 1)));

    const isDuplex =
      typeof data.isDuplex === 'boolean'
        ? data.isDuplex
        : String(data.isDuplex).toLowerCase() === 'true';

    const paperSize = UPLOAD_PAPERS.includes(String(data.paperSize || 'A4').toUpperCase())
      ? String(data.paperSize || 'A4').toUpperCase() : 'A4';

    // Never take an order the shop's printers cannot do: it would only
    // fail after the customer had paid.
    const refusal = printRefusal(
      await loadPrintOptions(this.prisma, kiosk.id), paperSize, isColor, isDuplex);
    if (refusal) {
      if (file.path) fs.promises.unlink(file.path).catch(() => null);
      throw new BadRequestException(refusal);
    }

    // DB Config price (admin page); env only seeds initial defaults.
    const rate = isColor ? appConfig.colorPrice : appConfig.bwPrice;
    const totalAmount = mulQty(rate, pageCount * copyCount);

    // No public /uploads fileUrl (static uploads are not served in
    // prod): payments/order dispatch resolve a signed URL from filePath.
    const fileUrl = null;

    // With a phone number the order shows up in the customer's history.
    let customerId: string | null = null;
    const phone = tryNormalizeBdPhoneNumber(data.userPhone ?? '');
    if (phone && this.customers) {
      customerId = (await this.customers.findOrCreate(phone).catch((err: any) => {
        this.logger.warn(`Customer lookup failed: ${err.message}`);
        return null;
      }))?.id ?? null;
    }

    const order = await this.prisma.order.create({
      data: {
        customerId,
        userId: data.userId ? String(data.userId).slice(0, 128) : null,
        userEmail: data.userEmail ? String(data.userEmail).slice(0, 254) : null,
        // +880 / spaces / Bengali digits -> canonical 01XXXXXXXXX.
        userPhone: data.userPhone
          ? tryNormalizeBdPhoneNumber(data.userPhone) ??
            (() => { throw new BadRequestException('সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন'); })()
          : null,
        kioskId: kiosk.deviceId, // Use validated deviceId
        // Forward slashes on every OS: ownership checks and signed URLs
        // match on them.
        filePath: file.path ? file.path.replace(/\\/g, '/') : null,
        fileName: file.originalname,
        fileUrl: fileUrl,
        pageCount: pageCount,
        copyCount: copyCount,
        isColor: isColor,
        isDuplex: isDuplex,
        orientation: ['portrait', 'landscape'].includes(
          String(data.orientation || 'portrait').toLowerCase())
          ? String(data.orientation || 'portrait').toLowerCase() : 'portrait',
        paperSize,
        fitMode: ['fit', 'fill'].includes(
          String(data.fitMode || 'fit').toLowerCase())
          ? String(data.fitMode || 'fit').toLowerCase() : 'fit',
        totalAmount: totalAmount,
        paymentStatus: PaymentStatus.PENDING,
        printStatus: PrintStatus.WAITING_FOR_PAYMENT,
      },
    });

    return order;
  }

  async getPendingOrders(kioskId: string): Promise<Order[]> {
    // Return both QUEUED (payment done, not yet printed) and
    // WAITING_FOR_PAYMENT with COMPLETED payment (edge case on restart)
    const orders = await this.prisma.order.findMany({
      where: {
        kioskId,
        paymentStatus: PaymentStatus.COMPLETED,
        printStatus: {
          in: [PrintStatus.QUEUED, PrintStatus.WAITING_FOR_PAYMENT],
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    // Template orders render after payment: until the rendered PDF
    // exists (filePath set) there is nothing printable to recover —
    // the gateway dispatches the render on kiosk register instead.
    const printable = await Promise.all(
      orders.map((o: any) => this.withPrintFile(o)),
    );
    return printable.filter(
      (o: any) => o && (o.serviceType !== 'TEMPLATE_STUDIO' || o.filePath),
    );
  }

  /** A photo order carries its finished sheet, or nothing to print yet. */
  private async withPrintFile(order: any): Promise<any | null> {
    if (order.serviceType !== 'PHOTO_STUDIO') return order;
    const job = await this.prisma.photoJob
      .findUnique({ where: { orderId: order.id } })
      .catch(() => null);
    const file = photoPrintFile(job);
    return file ? { ...order, filePath: file, fileUrl: null } : null;
  }

  async findAll(page = 1, limit = 50): Promise<Order[]> {
    const pageNum = Math.max(1, Math.floor(Number(page)) || 1);
    const limitNum = Math.min(100, Math.max(1, Math.floor(Number(limit)) || 50));
    const skip = (pageNum - 1) * limitNum;
    return this.prisma.order.findMany({
      skip,
      take: limitNum,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string): Promise<any> {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException(`Order with ID ${id} not found`);
    // GET /v1/order/:id is public (customer status polling by uuid):
    // never expose contact details or storage paths.
    const { userId, userEmail, userPhone, filePath, fileUrl, ...safe } =
      order as any;
    return safe;
  }

  async update(id: string, updateOrderDto: UpdateOrderDto): Promise<Order> {
    const order = await this.prisma.order.findUnique({ where: { id } });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (
      updateOrderDto.paymentStatus === PaymentStatus.COMPLETED &&
      order.paymentStatus !== PaymentStatus.COMPLETED
    ) {
      const updatedOrder = await this.prisma.order.update({
        where: { id },
        data: {
          ...updateOrderDto,
          printStatus: PrintStatus.QUEUED,
        },
      });

      const kiosk = await this.prisma.kiosk.findUnique({
        where: { deviceId: order.kioskId },
        include: {
          printers: {
            where: { isActive: true },
          },
        },
      });

      const selectedPrinter = this.selectPrinter(
        kiosk?.printers,
        order.isColor,
      );

      // A photo still being processed is sent when its sheet arrives.
      const printable = await this.withPrintFile(updatedOrder);
      if (printable) {
        const jobSent = this.printGateway.sendPrintJob(order.kioskId, {
          orderId: printable.id,
          orderNumber: printable.orderNumber,
          fileUrl: this.signedFileUrl(printable.filePath, printable.kioskId) || printable.fileUrl,
          filePath: printable.filePath,
          fileName: printable.fileName,
          pageCount: printable.pageCount,
          copyCount: printable.copyCount,
          isColor: printable.isColor,
          isDuplex: printable.isDuplex,
          orientation: printable.orientation,
          targetPrinter: selectedPrinter?.windowsName || null,
        });

        if (!jobSent) {
          this.logger.warn(
            `Kiosk ${order.kioskId} is OFFLINE. Order ${id} queued in DB.`,
          );
        }
      }

      return updatedOrder;
    }

    // Normal update (payment complete na hole)
    if (
      order.paymentStatus !== PaymentStatus.COMPLETED &&
      !updateOrderDto.paymentStatus
    ) {
      throw new ForbiddenException(
        'Please complete your payment before updating order status',
      );
    }

    return await this.prisma.order.update({
      where: { id },
      data: updateOrderDto,
    });
  }

  async remove(id: string): Promise<Order> {
    await this.findOne(id);
    return this.prisma.order.delete({ where: { id } });
  }
}