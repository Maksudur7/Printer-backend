import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { StorageService } from '../../shared/storage/storage.service';
import { PrintGateway } from '../print-gateway/print.gateway';
import { CustomerService } from '../customer/customer.service';
import { generateUniqueToken, normalizeServiceToken } from '../../common/utils/token.util';
import { toStorageAbsolutePath } from '../../common/utils/path.util';
import { templateTotal } from '../design-studio/design-pricing';
import { validateTemplateValues } from '../templates/templates.util';
import { assertServiceEnabled, assertShopOrderAllowed, loadAppConfigStrict } from '../config/app-config';
import {
  CreateTemplateJobDto,
  ReprintTemplateJobDto,
} from './dto/create-template-job.dto';
import { detailsErased, DETAILS_ERASED_MESSAGE } from '../../common/retention';

/**
 * Template Studio: dynamic library template + customer values -> paid
 * order -> agent render (render_template_job) -> PDF upload / socket
 * template_rendered -> print dispatch. Mirrors document-studio, with
 * two deliberate differences:
 *  - the template definition is snapshotted server-side at order time
 *    (client sends only slug + values, never body/style/price), and
 *  - rendering is dispatched only AFTER payment (payments service ->
 *    PrintGateway.dispatchTemplateRenderByOrder), so unpaid orders
 *    never consume kiosk render time.
 */
/**
 * The sheet a design was drawn for (`@page{size:54mm 86mm}`). The agent drops
 * @page from template CSS, so without these it prints every "Card" at
 * 89x51mm and every "Banner" at A3.
 */
export function designPageSizeMm(style: unknown): { widthMm?: number; heightMm?: number } {
  const m = /@page[^{]*\{[^}]*size\s*:\s*([\d.]+)mm\s+([\d.]+)mm/i.exec(String(style ?? ''));
  return m ? { widthMm: Number(m[1]), heightMm: Number(m[2]) } : {};
}

@Injectable()
export class TemplateStudioService {
  private readonly logger = new Logger(TemplateStudioService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly printGateway: PrintGateway,
    private readonly customerService: CustomerService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  private get templateJobs(): any {
    return (this.prisma as any).templateJob;
  }

  private async resolveKiosk(kioskIdInput: string) {
    const rawId = (kioskIdInput || '').trim();
    const kiosk =
      (await this.prisma.kiosk.findUnique({ where: { deviceId: rawId } })) ||
      (await this.prisma.kiosk.findUnique({ where: { id: rawId } }));
    if (!kiosk) {
      throw new BadRequestException(
        `সিস্টেমে কিওস্ক (${rawId}) নিবন্ধিত পাওয়া যায়নি`,
      );
    }
    return kiosk;
  }

  /** Public token/id lookup must not leak customer values (NID, address),
   *  the template snapshot, phone, or storage paths. */
  private sanitize(job: any) {
    if (!job) return job;
    const { customer, order, values, templateSnapshot, ...rest } = job;
    for (const k of Object.keys(rest)) if (/Path$/.test(k)) delete rest[k];
    return {
      ...rest,
      customer: customer ? { id: customer.id } : null,
      order: order
        ? {
            id: order.id,
            orderNumber: order.orderNumber,
            paymentStatus: order.paymentStatus,
            printStatus: order.printStatus,
            totalAmount: order.totalAmount,
          }
        : null,
    };
  }

  private fileAvailable(rel: string): boolean {
    try {
      if (this.storage) return this.storage.fileExists(rel);
      return fs.existsSync(toStorageAbsolutePath(rel));
    } catch {
      return false;
    }
  }

  async createTemplateJob(dto: CreateTemplateJobDto) {
    const appConfig = await assertServiceEnabled(this.prisma, 'templates', dto.kioskId);
    const kiosk = await this.resolveKiosk(dto.kioskId);

    // Idempotent submit: same clientRequestId -> existing job, no
    // second order/charge. A key reused for a different kiosk/template
    // is a conflict, not a silent alias.
    if (dto.clientRequestId) {
      const existing = await this.templateJobs
        .findUnique({
          where: { clientRequestId: dto.clientRequestId },
          include: { order: true },
        })
        .catch(() => null);
      if (existing) {
        if (
          existing.kioskId !== kiosk.deviceId ||
          existing.templateSlug !== dto.slug
        ) {
          throw new ConflictException(
            'clientRequestId already used for another order',
          );
        }
        return {
          success: true,
          duplicate: true,
          jobId: existing.id,
          token: existing.token,
          orderId: existing.orderId,
          totalAmount: existing.totalAmount,
          renderQueued: false,
          job: this.sanitize(existing),
        };
      }
    }

    const template: any = await (this.prisma as any).template
      ?.findFirst({ where: { slug: dto.slug, active: true } })
      .catch(() => null);
    if (!template) {
      throw new NotFoundException(
        `টেমপ্লেট "${dto.slug}" পাওয়া যায়নি বা বন্ধ আছে`,
      );
    }

    const { values, errors } = validateTemplateValues(
      template.fields,
      dto.values,
    );
    if (errors.length) {
      throw new BadRequestException({
        message: 'টেমপ্লেটের তথ্য ঠিক করুন',
        errors,
      });
    }

    // Design-studio photo slots: load each uploaded photo now (before any
    // order exists) so a missing/expired photo fails cleanly. They are
    // inlined into the frozen snapshot below as data: URLs — the agent
    // renderer blocks network access, and values stay small.
    const photoData = new Map<string, string>();
    for (const f of (Array.isArray(template.fields) ? template.fields : []) as any[]) {
      if (f?.type !== 'image') continue;
      const key = values[f.key];
      if (!key) { photoData.set(f.key, ''); continue; }
      if (!this.storage) throw new BadRequestException('File storage is not configured');
      try {
        const buf = await this.storage.readFile(key);
        photoData.set(f.key, `data:image/jpeg;base64,${buf.toString('base64')}`);
      } catch {
        throw new BadRequestException('আপনার দেওয়া ছবিটি পাওয়া যায়নি। ছবিটি আবার দিন।');
      }
      values[f.key] = '';
    }

    let customer: any = null;
    if (dto.phone) {
      try {
        customer = await this.customerService.findOrCreate(dto.phone, dto.name);
        await this.prisma.customer.update({
          where: { id: customer.id },
          data: { totalJobs: { increment: 1 } },
        });
      } catch (err) {
        this.logger.warn(`Customer lookup/upsert failed: ${err.message}`);
      }
    }

    const token = await generateUniqueToken('TP', async (t) => {
      const exists = await this.templateJobs
        .findUnique({ where: { token: t } })
        .catch(() => null);
      return !!exists;
    });

    // Server-side pricing; any client-sent price is ignored.
    const priced = templateTotal(template, Number(dto.copyCount) || 1, dto.isColor, appConfig);
    const paperSize = String(template.paper || 'A4');
    const orientation =
      template.orientation === 'landscape' ? 'landscape' : 'portrait';

    const order = await this.prisma.order.create({
      data: {
        kioskId: kiosk.deviceId,
        customerId: customer?.id ?? null,
        serviceType: 'TEMPLATE_STUDIO' as any,
        fileName: `${template.slug}-${token}.pdf`,
        pageCount: 1,
        copyCount: priced.copyCount,
        isColor: !!dto.isColor,
        orientation,
        paperSize,
        totalAmount: priced.totalAmount,
        paymentStatus: 'PENDING',
        printStatus: 'WAITING_FOR_PAYMENT',
      },
    });

    // Frozen contract for the agent renderer (template_renderer.py):
    // later admin edits/deactivation never change a paid job.
    const templateSnapshot = {
      slug: template.slug,
      category: template.category,
      subcategory: template.subcategory,
      language: template.language,
      title: template.title,
      fields: template.fields,
      body: [...photoData].reduce(
        (body, [key, url]) => body.split(`{{${key}}}`).join(url),
        String(template.body),
      ),
      style: template.style ?? '',
      paper: paperSize,
      ...designPageSizeMm(template.style),
      orientation,
      margins: template.margins ?? {},
      font: template.font ?? '',
      version: template.version ?? 1,
      // Uploaded-asset templates (PNG/JPG/PDF/...): agent fetches this
      // storage key to render/print the asset with the values.
      assetPath: template.assetPath ?? null,
      assetKind: template.assetKind ?? null,
    };

    let job: any;
    try {
      job = await this.templateJobs.create({
        data: {
          token,
          orderId: order.id,
          customerId: customer?.id ?? null,
          kioskId: kiosk.deviceId,
          templateId: template.id,
          templateSlug: template.slug,
          templateTitle: template.title,
          templateSnapshot,
          values,
          copyCount: priced.copyCount,
          isColor: !!dto.isColor,
          paperSize,
          orientation,
          totalAmount: priced.totalAmount,
          clientRequestId: dto.clientRequestId || null,
          status: 'PENDING',
        },
      });
    } catch (err) {
      // Lost an idempotency race: drop the orphan order, return winner.
      await this.prisma.order
        .delete({ where: { id: order.id } })
        .catch(() => null);
      if (dto.clientRequestId) {
        const winner = await this.templateJobs
          .findUnique({
            where: { clientRequestId: dto.clientRequestId },
            include: { order: true },
          })
          .catch(() => null);
        if (winner) {
          return {
            success: true,
            duplicate: true,
            jobId: winner.id,
            token: winner.token,
            orderId: winner.orderId,
            totalAmount: winner.totalAmount,
            renderQueued: false,
            job: this.sanitize(winner),
          };
        }
      }
      throw err;
    }

    return {
      success: true,
      jobId: job.id,
      token: job.token,
      orderId: order.id,
      customer: customer ? { id: customer.id } : null,
      totalAmount: priced.totalAmount,
      // Render dispatches on payment completion, not now.
      renderQueued: false,
      job: this.sanitize(job),
    };
  }

  /**
   * Operator (kiosk/admin) render trigger: only for paid orders.
   * FAILED jobs are reset to PENDING first; the gateway claim keeps
   * duplicate triggers from double-rendering.
   */
  async triggerRender(jobId: string, deviceId?: string) {
    const job = await this.findById(jobId);
    if (detailsErased(job.values, job.createdAt, 'documents')) {
      throw new BadRequestException(DETAILS_ERASED_MESSAGE);
    }
    if (deviceId && job.kioskId !== deviceId) {
      throw new ForbiddenException('Job belongs to another kiosk');
    }
    if (!job.orderId || job.order?.paymentStatus !== 'COMPLETED') {
      throw new BadRequestException(
        'পেমেন্ট সম্পন্ন না হলে রেন্ডার শুরু হবে না',
      );
    }
    if (job.status === 'FAILED') {
      await this.templateJobs.updateMany({
        where: { id: jobId, status: 'FAILED' },
        data: { status: 'PENDING', error: null },
      });
      if (job.order?.printStatus === 'FAILED') {
        await this.prisma.order.update({
          where: { id: job.orderId },
          data: { printStatus: 'QUEUED' },
        }).catch(() => null);
      }
    }
    const renderQueued = await this.printGateway.dispatchTemplateRender(jobId);
    const fresh = await this.templateJobs.findUnique({ where: { id: jobId } });
    return {
      success: true,
      jobId,
      status: fresh?.status ?? job.status,
      renderQueued,
    };
  }

  /**
   * Agent uploads the rendered output here (no shared filesystem).
   * Kiosk-or-admin guarded in the controller; a kiosk caller must own
   * the job, an admin caller (no req.kiosk) may upload for any job.
   * Idempotent: re-uploading the same output for a READY job is a
   * no-op success and never re-dispatches a printing/completed order.
   */
  async uploadOutput(
    jobId: string,
    deviceId: string | undefined,
    file: Express.Multer.File,
    kind = 'output',
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Output file required');
    }
    if (!['output', 'preview'].includes(kind)) {
      throw new BadRequestException(`Unknown output kind: ${kind}`);
    }
    const job: any = await this.templateJobs.findUnique({
      where: { id: jobId },
    });
    if (!job) throw new NotFoundException('Job not found');
    if (deviceId && job.kioskId !== deviceId) {
      throw new ForbiddenException('Job belongs to another kiosk');
    }
    if (job.status === 'COMPLETED') {
      throw new BadRequestException(
        'Job already completed; output upload refused',
      );
    }
    const ext = (path.extname(file.originalname || '') || '').toLowerCase();
    const isPdf = file.buffer.subarray(0, 5).toString() === '%PDF-';
    const isHtml =
      ['.html', '.htm'].includes(ext) &&
      /^\s*<!doctype html|^\s*<html/i.test(
        file.buffer.subarray(0, 512).toString('utf8'),
      );
    const isJpg = file.buffer[0] === 0xff && file.buffer[1] === 0xd8;
    if (
      kind === 'preview'
        ? !(isJpg && ['.jpg', '.jpeg'].includes(ext))
        : !((isPdf && ext === '.pdf') || isHtml)
    ) {
      throw new BadRequestException(
        kind === 'preview'
          ? 'Preview must be a JPEG'
          : 'Print file must be a PDF (or agent HTML fallback)',
      );
    }
    // Already rendered + stored: duplicate delivery is a no-op.
    if (kind === 'output' && job.status === 'READY' && job.outputFilePath) {
      return {
        success: true,
        duplicate: true,
        jobId,
        kind,
        path: job.outputFilePath,
      };
    }
    const key = `templates/${kind}/${jobId}_${Date.now()}${ext}`;
    if (this.storage) {
      await this.storage.saveFile(key, file.buffer, file.mimetype);
    } else {
      const abs = toStorageAbsolutePath(key);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, file.buffer);
    }
    if (kind === 'preview') {
      await this.templateJobs.update({
        where: { id: jobId },
        data: { previewImagePath: key },
      });
      return { success: true, jobId, kind, path: key };
    }
    if (isHtml) {
      // Chromium-unavailable fallback is stored for the operator but is
      // not printable: fail honestly, never dispatch HTML to a printer.
      await this.templateJobs.update({
        where: { id: jobId },
        data: {
          outputFilePath: key,
          status: 'FAILED',
          error: 'Agent rendered HTML fallback, not a printable PDF',
        },
      });
      if (job.orderId) {
        await this.prisma.order.updateMany({
          where: {
            id: job.orderId,
            paymentStatus: 'COMPLETED',
            printStatus: { in: ['QUEUED', 'WAITING_FOR_PAYMENT'] },
          },
          data: { printStatus: 'FAILED' },
        }).catch(() => null);
      }
      return { success: true, jobId, kind, path: key, format: 'html' };
    }
    const updated = await this.templateJobs.update({
      where: { id: jobId },
      data: { outputFilePath: key, status: 'READY', error: null },
    });
    if (job.orderId) {
      await this.prisma.order
        .update({ where: { id: job.orderId }, data: { filePath: key } })
        .catch(() => null);
      // Paid before render finished (HTTP upload path): dispatch print
      // now, mirroring the socket template_rendered handler.
      await this.printGateway
        .dispatchIfPaid(updated, key, 'TEMPLATE_STUDIO')
        .catch(() => null);
    }
    return { success: true, jobId, kind, path: key, format: 'pdf' };
  }

  async findByToken(token: string) {
    return this.sanitize(await this.findByTokenRaw(token));
  }

  private async findByTokenRaw(token: string) {
    const job = await this.templateJobs.findUnique({
      where: { token: normalizeServiceToken(token) },
      include: {
        customer: { select: { id: true, phone: true, name: true } },
        order: {
          select: {
            id: true,
            orderNumber: true,
            paymentStatus: true,
            printStatus: true,
            totalAmount: true,
          },
        },
      },
    });
    if (!job) throw new NotFoundException(`Token ${token} পাওয়া যায়নি`);
    return job;
  }

  async findByIdPublic(jobId: string) {
    return this.sanitize(await this.findById(jobId));
  }

  async findById(jobId: string) {
    const job = await this.templateJobs.findUnique({
      where: { id: jobId },
      include: { customer: true, order: true },
    });
    if (!job) throw new NotFoundException(`Template Job ${jobId} পাওয়া যায়নি`);
    return job;
  }

  /** Reprint creates a fresh paid order against the rendered PDF. */
  async reprint(token: string, dto: ReprintTemplateJobDto) {
    const job = await this.findByTokenRaw(token);
    if (!['READY', 'PRINTING', 'COMPLETED'].includes(job.status)) {
      throw new BadRequestException(
        `Job is ${job.status}; it cannot be reprinted`,
      );
    }
    if (!job.outputFilePath || !job.outputFilePath.endsWith('.pdf')) {
      throw new BadRequestException('প্রিন্ট PDF এখনও তৈরি হয়নি');
    }
    if (!this.fileAvailable(job.outputFilePath)) {
      throw new BadRequestException(
        'প্রিন্ট PDF সার্ভারে খুঁজে পাওয়া যায়নি। পুনরায় রেন্ডার করতে হবে।',
      );
    }
    const kiosk = await this.resolveKiosk(dto.kioskId || job.kioskId);
    await assertShopOrderAllowed(this.prisma, kiosk.deviceId, 'reprint');
    // reprint order pricing: fail-closed (503 on DB error, never default prices)
    const appConfig = await loadAppConfigStrict(this.prisma, kiosk.deviceId);
    const priced = templateTotal(
      job.templateSnapshot ?? {},
      Number(dto.copyCount) || job.copyCount || 1,
      job.isColor,
      appConfig,
    );
    const updatedJob = await this.templateJobs.update({
      where: { token: job.token },
      data: { reprintCount: { increment: 1 }, lastReprintAt: new Date() },
    });
    const reprintOrder = await this.prisma.order.create({
      data: {
        kioskId: kiosk.deviceId,
        customerId: job.customerId,
        serviceType: 'REPRINT',
        filePath: job.outputFilePath,
        fileName: `Reprint-${job.token}.pdf`,
        pageCount: 1,
        copyCount: priced.copyCount,
        isColor: job.isColor,
        orientation: job.orientation,
        paperSize: job.paperSize,
        totalAmount: priced.totalAmount,
        paymentStatus: 'PENDING',
        printStatus: 'WAITING_FOR_PAYMENT',
      },
    });
    await this.prisma.reprintLog
      .create({
        data: {
          token: job.token,
          serviceType: 'TEMPLATE_STUDIO' as any,
          jobId: job.id,
          kioskId: kiosk.deviceId,
          copyCount: priced.copyCount,
          amountPaid: 0,
          orderId: reprintOrder.id,
        },
      })
      .catch(() => null);
    return {
      success: true,
      message: `${job.token} রিপ্রিন্ট অর্ডারে যুক্ত হয়েছে। অনুগ্রহ করে পেমেন্ট সম্পন্ন করুন।`,
      reprintCount: updatedJob.reprintCount,
      orderId: reprintOrder.id,
      requiresPayment: true,
      totalAmount: priced.totalAmount,
      job: this.sanitize(updatedJob),
    };
  }
}
