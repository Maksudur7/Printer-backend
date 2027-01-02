import { onShopSessionsEnd } from '../../common/shop-sessions';
import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import * as QRCode from 'qrcode';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { timingSafeEqualStr } from '../../shared/guards/kiosk-auth.guard';
import { StorageService } from '../../shared/storage/storage.service';
import { designSheets } from '../design-studio/design-pricing';
import { normalizeBdPhoneNumber } from '../../common/utils/phone.util';
import { NEW_SHOP_COMMISSION, sanitizeSoftwareVersion } from '../config/shop-config';
import { syncPrinters } from '../kiosk/printer-sync';
import { isDuplicateSocketEvent } from '../../common/socket-dedupe';
import { sendSms, smsConfigured } from '../../shared/sms/sms';
import { decimalsToNumbers, money } from '../../common/money';

@Injectable()
@WebSocketGateway({
  cors: {
    origin: (
      process.env.ALLOWED_ORIGINS ||
      `${process.env.FRONTEND_URL || ' http://localhost:3000'},http://localhost:3000,http://127.0.0.1:3000`
    )
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    credentials: true,
  },
  namespace: '/kiosk',
})
export class PrintGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(PrintGateway.name);
  private kioskSockets = new Map<string, string>();
  /** In-memory ack tracking; durable queue needs a DB migration (see report). */
  private pendingAcks = new Map<string, { deviceId: string; payload: any; attempts: number; timer?: NodeJS.Timeout }>();

  constructor(private readonly prisma: PrismaService,
              @Optional() private readonly storage?: StorageService) { }

  // ─── Connection Events (with Authentication) ─────────────────────────────
  /** Auth runs as namespace middleware, so it finishes BEFORE the socket
   *  is connected. In handleConnection it raced the kiosk's immediate
   *  `kiosk:register`, which arrived while the DB lookup was still pending
   *  and was rejected as a deviceId mismatch. */
  afterInit(server: Server) {
    onShopSessionsEnd((deviceId) => void this.endSessions(deviceId));
    server.use((client, next) => {
      this.authenticate(client)
        .then((reason) => {
          if (!reason) return next();
          this.logger.warn(`Kiosk WS rejected (${reason}): ${client.id}`);
          next(new Error(reason));
        })
        .catch((e) => {
          this.logger.error(`Kiosk WS auth failed: ${e?.message ?? e}`);
          next(new Error('kiosk auth unavailable'));
        });
    });
  }

  /** Returns the rejection reason, or null after setting client.data.deviceId.
   *  Kiosk auth is REQUIRED: deviceId + matching per-device apiSecret. */
  private async authenticate(client: Socket): Promise<string | null> {
    const token = client.handshake.auth?.token ||
      client.handshake.headers?.['x-kiosk-token'];
    const deviceId = client.handshake.auth?.deviceId ||
      client.handshake.query?.deviceId;

    if (!deviceId) return 'deviceId is required';
    if (!token) return 'kiosk token is required';
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId: String(deviceId) } });
    if (!kiosk) return 'unknown kiosk';
    if (!kiosk.apiSecret) return 'kiosk secret not provisioned; admin must rotate/provision it';
    if (!timingSafeEqualStr(String(token), kiosk.apiSecret)) return 'invalid kiosk token';

    client.data.deviceId = String(deviceId);
    return null;
  }

  handleConnection(client: Socket) {
    this.logger.log(`Kiosk connected: ${client.id} (device: ${client.data.deviceId})`);
  }


  /** Agent-reported paths must stay inside uploads/ with a sane extension;
   *  a compromised/buggy kiosk must not point a job at arbitrary files. */
  private safeRelPath(raw: any, exts: string[]): string | null {
    const clean = String(raw || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!clean || clean.includes('..') || clean.includes('\0')) return null;
    const rel = clean.startsWith('uploads/') ? clean : `uploads/${clean}`;
    return exts.some((e) => rel.toLowerCase().endsWith(e)) ? rel : null;
  }

  /** Only the kiosk that owns a job may report its render/print state. */
  private async ownedJob(model: string, jobId: string, client: Socket) {
    if (!jobId || !client?.data?.deviceId) return null;
    const job = await (this.prisma as any)[model]
      ?.findUnique({ where: { id: jobId } }).catch(() => null);
    return job && job.kioskId === client.data.deviceId ? job : null;
  }

  /**
   * Duplicate socket-event guard (gap wave-2): agent replays after
   * reconnect/offline carry the same idempotencyKey + payload; those
   * must not re-run the handler (second dispatch = duplicate print).
   * Same key with a changed payload still processes.
   */
  private async isDuplicate(event: string, data: any, client: Socket) {
    const dup = await isDuplicateSocketEvent(
      this.prisma,
      client?.data?.deviceId,
      event,
      data,
    ).catch(() => false);
    if (dup) this.logger.log(`Duplicate socket event skipped: ${event}`);
    return dup;
  }

  /** Render finished after payment: dispatch now (payment-time dispatch
   *  had no file yet). Visiting cards print sheets, not card count. */
  async dispatchIfPaid(job: any, relPath: string, serviceType: string) {
    if (!job?.orderId) return;
    const order = await this.prisma.order.findUnique({
      where: { id: job.orderId } }).catch(() => null);
    if (!order || order.paymentStatus !== 'COMPLETED') return;
    // Duplicate render events / re-uploads must not re-print an order
    // that is already printing or done.
    if (['PRINTING', 'COMPLETED'].includes(order.printStatus)) return;
    // Already ACKed/printed dispatch exists: a duplicate rendered
    // event must not send the job to the printer a second time.
    const existingPrintJob = await (this.prisma as any).printJob
      ?.findFirst({
        where: { orderId: order.id, status: { in: ['ACKED', 'PRINTED'] } },
        select: { id: true },
      })
      .catch(() => null);
    if (existingPrintJob) return;
    await this.prisma.order.update({ where: { id: order.id },
      data: { filePath: relPath, printStatus: 'QUEUED' } }).catch(() => null);
    const clean = relPath.replace(/^uploads\//, '');
    this.sendPrintJob(order.kioskId, {
      orderId: order.id, orderNumber: order.orderNumber,
      fileUrl: this.storage ? this.storage.getSignedUrl(clean, 6 * 3600, order.kioskId) : null,
      filePath: relPath, fileName: order.fileName,
      pageCount: job.pageCount ?? order.pageCount,
      copyCount: serviceType === 'DESIGN_STUDIO'
        ? designSheets(job.serviceType, order.copyCount) : order.copyCount,
      isColor: order.isColor, paperSize: job.paperSize || order.paperSize || 'A4',
      serviceType, token: job.token, totalAmount: money(order.totalAmount),
    });
  }

  /**
   * Dispatch render_template_job for a PAID template order. Idempotent:
   * the PENDING -> RENDERING transition is an atomic claim, so duplicate
   * payment webhooks / retries / operator clicks emit exactly once.
   * Kiosk offline: the claim is rolled back to PENDING so a later retry
   * (operator render button / next payment event) can dispatch again.
   * Returns true only when the event was emitted to an online kiosk.
   */
  async dispatchTemplateRender(jobId: string): Promise<boolean> {
    const job: any = await (this.prisma as any).templateJob
      ?.findUnique({ where: { id: jobId }, include: { customer: true } })
      .catch(() => null);
    if (!job?.orderId) return false;
    const order = await this.prisma.order.findUnique({
      where: { id: job.orderId },
    }).catch(() => null);
    if (!order || order.paymentStatus !== 'COMPLETED') return false;
    if (job.status === 'READY' && job.outputFilePath) {
      // Already rendered (e.g. re-payment event): print, don't re-render.
      await this.dispatchIfPaid(job, job.outputFilePath, 'TEMPLATE_STUDIO');
      return true;
    }
    const claimed = await (this.prisma as any).templateJob.updateMany({
      where: { id: job.id, status: 'PENDING' },
      data: { status: 'RENDERING', error: null },
    }).catch(() => ({ count: 0 }));
    if (!claimed?.count) return false; // already rendering/done/failed
    const online = this.emitToKiosk(job.kioskId, 'render_template_job', {
      jobId: job.id,
      token: job.token,
      orderId: job.orderId,
      slug: job.templateSlug,
      template: job.templateSnapshot,
      values: job.values,
      customerPhone: job.customer?.phone || undefined,
      copyCount: job.copyCount,
      isColor: job.isColor,
      paperSize: job.paperSize,
      orientation: job.orientation,
    });
    if (!online) {
      await (this.prisma as any).templateJob.updateMany({
        where: { id: job.id, status: 'RENDERING' },
        data: { status: 'PENDING' },
      }).catch(() => null);
      this.logger.warn(
        `Template render not dispatched (kiosk offline): ${job.token}`,
      );
      return false;
    }
    return true;
  }

  async dispatchTemplateRenderByOrder(orderId: string): Promise<boolean> {
    const job: any = await (this.prisma as any).templateJob
      ?.findUnique({ where: { orderId }, select: { id: true } })
      .catch(() => null);
    return job ? this.dispatchTemplateRender(job.id) : false;
  }

  private async endSessions(deviceId: string) {
    try {
      for (const socket of await this.server.fetchSockets()) {
        if (socket.data.deviceId === deviceId) socket.disconnect(true);
      }
    } catch (err) {
      this.logger.error(`Could not disconnect ${deviceId}: ${(err as Error).message}`);
    }
  }

  handleDisconnect(client: Socket) {
    for (const [deviceId, socketId] of this.kioskSockets.entries()) {
      if (socketId === client.id) {
        this.kioskSockets.delete(deviceId);
        this.logger.log(`Kiosk OFFLINE: ${deviceId}`);
        break;
      }
    }
  }

  // ─── Kiosk Register & Sync ────────────────────────────────────────────────
  @SubscribeMessage('kiosk:register')
  async handleRegister(
    @MessageBody() data: { deviceId: string; name?: string; printers: any[]; softwareVersion?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { deviceId, name, printers } = data;
    const softwareVersion = sanitizeSoftwareVersion(data?.softwareVersion);
    if (!client.data.deviceId || client.data.deviceId !== deviceId) {
      client.emit('kiosk:registered', { success: false, error: 'deviceId does not match authenticated kiosk' });
      client.disconnect(true);
      return;
    }
    this.kioskSockets.set(deviceId, client.id);
    void client.join(deviceId);

    try {
      // QR Code URL Generate koro (Frontend link)
      // Vercel-e deploy korle oboshoy FRONTEND_URL environment variable set korte hobe
      const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim();
      const scanUrl = `${frontendUrl.replace(/\/$/, '')}/?kiosk=${encodeURIComponent(deviceId)}`;
      // Made here: no outside service learns which shops exist.
      const qrCodeUrl = await QRCode.toDataURL(scanUrl);

      this.logger.log(`Generated QR for Kiosk ${deviceId}: ${scanUrl}`);

      // ১. Kiosk Upsert (Thakle update, na thakle create)
      const kiosk = await this.prisma.kiosk.upsert({
        where: { deviceId },
        update: {
          lastHeartbeat: new Date(),
          status: 'ONLINE',
          qrCodeUrl, // Update QR code if changed
          ...(softwareVersion ? { softwareVersion } : {}),
        } as any,
        create: {
          deviceId,
          name: name || `Kiosk ${deviceId}`,
          status: 'ONLINE',
          qrCodeUrl,
          commissionRate: NEW_SHOP_COMMISSION,
          lastHeartbeat: new Date(),
          ...(softwareVersion ? { softwareVersion } : {}),
        } as any,
      });

      // ২. Printers Sync (capabilities + status/paper/queue/default;
      // admin role/isDefault are never overwritten by the agent)
      const printerCount = await syncPrinters(this.prisma, kiosk.id, printers);

      this.logger.log(`Kiosk Sync: ${deviceId} | ${printerCount} Printers`);

      client.emit('kiosk:registered', {
        success: true,
        kioskId: kiosk.id,
        message: 'Kiosk and printers synchronized successfully',
      });

      // Paid template orders whose render could not dispatch while the
      // kiosk was offline (claim rolled back to PENDING) go out now.
      const pendingTemplateJobs: any[] = await (this.prisma as any).templateJob
        ?.findMany({
          where: {
            kioskId: deviceId,
            status: 'PENDING',
            order: { paymentStatus: 'COMPLETED' },
          },
          select: { id: true },
          orderBy: { createdAt: 'asc' },
          take: 50,
        })
        .catch(() => []);
      for (const pending of pendingTemplateJobs || []) {
        await this.dispatchTemplateRender(pending.id).catch(() => false);
      }
    } catch (error) {
      this.logger.error(`Registration failed: ${error.message}`);
      client.emit('kiosk:registered', { success: false, error: error.message });
    }
  }

  // ─── Printer Sync ─────────────────────────────────────────────────────────
  // Agent contract: socket `kiosk:printers`
  //   { deviceId, printers: [{ windowsName, displayName, status,
  //       isColor, paperSizes, isDefault, queueCount, driverName,
  //       portName, role, capabilities }], softwareVersion? }
  // Same payload as PATCH /v1/kiosks/:deviceId/printers. Replies via
  // ack callback (return value) and a `kiosk:printers:synced` event.
  @SubscribeMessage('kiosk:printers')
  async handlePrinters(
    @MessageBody()
    data: { deviceId: string; printers: any[]; softwareVersion?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const deviceId = data?.deviceId || client.data.deviceId;
    if (!client.data.deviceId || client.data.deviceId !== deviceId) {
      const failure = {
        success: false,
        error: 'deviceId does not match authenticated kiosk',
      };
      client.emit('kiosk:printers:synced', failure);
      return failure;
    }
    try {
      const kiosk = await this.prisma.kiosk.findUnique({
        where: { deviceId },
        select: { id: true },
      });
      if (!kiosk) throw new Error('Unknown kiosk');
      const synced = await syncPrinters(this.prisma, kiosk.id, data?.printers);
      const softwareVersion = sanitizeSoftwareVersion(data?.softwareVersion);
      await this.prisma.kiosk.update({
        where: { deviceId },
        data: {
          lastHeartbeat: new Date(),
          ...(softwareVersion ? { softwareVersion } : {}),
        } as any,
      });
      const result = { success: true, deviceId, synced };
      client.emit('kiosk:printers:synced', result);
      return result;
    } catch (error) {
      const failure = { success: false, error: error.message };
      client.emit('kiosk:printers:synced', failure);
      return failure;
    }
  }

  // ─── Print Status Update ──────────────────────────────────────────────────
  // Agent jakhon print sesh kore, ei event pathay

  @SubscribeMessage('print:status')
  async handlePrintStatus(
    @MessageBody()
    data: { orderId: string; status: string; deviceId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const allowed = ['QUEUED', 'PRINTING', 'COMPLETED', 'FAILED'];
    if (!allowed.includes(String(data?.status))) return;
    if (await this.isDuplicate('print:status', data, client)) {
      return { success: true, duplicate: true };
    }
    const order = await this.prisma.order.findUnique({
      where: { id: data.orderId }, select: { kioskId: true, paymentStatus: true, printStatus: true,
        orderNumber: true, userPhone: true, customer: { select: { phone: true } } } }).catch(() => null);
    if (!order || order.kioskId !== client?.data?.deviceId) {
      this.logger.warn(`print:status rejected for order ${data?.orderId}`);
      return;
    }
    // An unpaid order can never be reported printing/completed, and a
    // completed order cannot be rewound by a stray status event.
    if (order.paymentStatus !== 'COMPLETED' &&
        ['PRINTING', 'COMPLETED'].includes(String(data.status))) return;
    if (order.printStatus === 'COMPLETED' && data.status !== 'COMPLETED') return;
    try {
      await this.prisma.order.update({
        where: { id: data.orderId },
        data: { printStatus: data.status as any },
      });
      if (data.status === 'COMPLETED') {
        await (this.prisma as any).printJob?.updateMany({
          where: { orderId: data.orderId, status: { in: ['QUEUED', 'SENT', 'ACKED'] } },
          data: { status: 'PRINTED', printedAt: new Date() },
        }).catch(() => null);
      }
      // Template jobs print through the generic queue (no print_completed
      // token event), so mirror the terminal state onto the job row.
      if (['PRINTING', 'COMPLETED', 'FAILED'].includes(String(data.status))) {
        await (this.prisma as any).templateJob?.updateMany({
          where: {
            orderId: data.orderId,
            status: { in: ['READY', 'PRINTING'] },
          },
          data: { status: data.status },
        }).catch(() => null);
      }
      // The shop PC's print queue reports the order only, so finish the
      // order's photo, design or document job here too; otherwise the
      // customer's history keeps saying it is still being made.
      if (data.status === 'COMPLETED') {
        const done = { status: 'COMPLETED' };
        await (this.prisma as any).photoJob?.updateMany({
          where: { orderId: data.orderId,
                   status: { notIn: ['NEEDS_REVIEW', 'REJECTED', 'COMPLETED'] } },
          data: done,
        }).catch(() => null);
        for (const model of ['designJob', 'documentJob']) {
          await (this.prisma as any)[model]?.updateMany({
            where: { orderId: data.orderId, status: { notIn: ['COMPLETED'] } },
            data: done,
          }).catch(() => null);
        }
      }
      this.server.to(client.data.deviceId)
        .emit(`order:${data.orderId}:status`, { status: data.status });
      if (data.status === 'COMPLETED' && order.printStatus !== 'COMPLETED') {
        this.textReady(order);
      }
    } catch (error) {
      this.logger.error(`Failed to update order status: ${error.message}`);
    }
  }

  /** "Come and collect it." Off unless SMS_READY_ENABLED=true: each text
   *  costs money. Never holds up or fails the print. */
  private textReady(order: {
    orderNumber: number; userPhone: string | null; customer: { phone: string } | null;
  }) {
    if (process.env.SMS_READY_ENABLED !== 'true' || !smsConfigured()) return;
    let phone: string;
    try {
      phone = normalizeBdPhoneNumber(order.customer?.phone ?? order.userPhone ?? '');
    } catch {
      return; // no usable number was given
    }
    void sendSms(phone, `SmartPrint: order #${order.orderNumber} is printed. Please collect it from the shop.`);
  }

  // ─── Photo Job Events ─────────────────────────────────────────────────────
  @SubscribeMessage('photo_job_processed')
  async handlePhotoJobProcessed(
    @MessageBody()
    data: {
      jobId: string;
      token?: string;
      processedImagePath?: string;
      sheetImagePath?: string;
      thumbnailPath?: string;
      needsReview?: boolean;
      reviewReasons?: string[];
      status?: string;
    },
    @ConnectedSocket() client: Socket,
  ) {
    // Only the owning (authenticated) kiosk may report processing state,
    // same as design/document handlers.
    const existing = await this.ownedJob('photoJob', data?.jobId, client);
    if (!existing) { this.logger.warn(`photo_job_processed rejected: ${data?.jobId}`); return; }
    if (await this.isDuplicate('photo_job_processed', data, client)) return;
    if (['REJECTED', 'COMPLETED'].includes(existing.status)) return;
    // Quality gate: an AI/agent-flagged photo is NOT print-ready and
    // must not be auto-dispatched; an operator has to approve it first.
    // previewFlagged: the AI flagged what the customer approved, and the
    // shop PC prints that as it is, so it cannot notice by itself.
    const needsReview = existing.previewFlagged === true ||
      data.needsReview === true || data.status === 'NEEDS_REVIEW';
    const reviewReasons = Array.isArray(data.reviewReasons)
      ? data.reviewReasons.filter((r) => typeof r === 'string').slice(0, 20)
      : [];
    const status = needsReview ? 'NEEDS_REVIEW' : 'READY';
    this.logger.log(
      `Photo job processed: ${data.jobId} (${data.token || ''}) status=${status}` +
        (needsReview ? ` reasons=${reviewReasons.join(',')}` : ''),
    );
    try {
      const updateData: any = { status };
      const exts = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
      const processed = this.safeRelPath(data.processedImagePath, exts);
      const sheet = this.safeRelPath(data.sheetImagePath, exts);
      const thumb = this.safeRelPath(data.thumbnailPath, exts);
      if (processed) updateData.processedImagePath = processed;
      if (sheet) updateData.sheetImagePath = sheet;
      if (thumb) updateData.thumbnailPath = thumb;

      const job = await this.prisma.photoJob.update({
        where: { id: data.jobId },
        data: updateData,
      });

      // Deliberately no dispatchIfPaid here (unlike design/document):
      // photo print dispatch happens at payment time, and a
      // needs-review job must never be auto-dispatched from this event.
      const payload = { status, needsReview, reviewReasons, job: decimalsToNumbers(job) };
      this.server.to(client.data.deviceId).emit(`photo_job:${data.jobId}:status`, payload);
      if (data.token) {
        this.server.to(client.data.deviceId).emit(`photo_job:token:${data.token}:status`, payload);
      }
    } catch (error) {
      this.logger.error(`Error updating photo_job_processed: ${error.message}`);
    }
  }

  @SubscribeMessage('photo_job_failed')
  async handlePhotoJobFailed(
    @MessageBody()
    data: { jobId: string; token?: string; error?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const existingFailed = await this.ownedJob('photoJob', data?.jobId, client);
    if (!existingFailed || ['REJECTED', 'COMPLETED'].includes(existingFailed.status)) {
      this.logger.warn(`photo_job_failed rejected: ${data?.jobId}`);
      return;
    }
    if (await this.isDuplicate('photo_job_failed', data, client)) return;
    this.logger.error(`Photo job failed: ${data.jobId} - ${data.error}`);
    try {
      const job = await this.prisma.photoJob.update({
        where: { id: data.jobId },
        data: { status: 'FAILED' },
      });

      this.server.to(client.data.deviceId).emit(`photo_job:${data.jobId}:status`, { status: 'FAILED', error: data.error, job: decimalsToNumbers(job) });
      if (data.token) {
        this.server.to(client.data.deviceId).emit(`photo_job:token:${data.token}:status`, { status: 'FAILED', error: data.error, job: decimalsToNumbers(job) });
      }
    } catch (error) {
      this.logger.error(`Error updating photo_job_failed: ${error.message}`);
    }
  }

  // ─── Design Studio Events ─────────────────────────────────────────────────
  @SubscribeMessage('design_rendered')
  async handleDesignRendered(
    @MessageBody()
    data: {
      jobId: string;
      token?: string;
      printFilePath?: string;
      previewImagePath?: string;
    },
    @ConnectedSocket() client: Socket,
  ) {
    const existing = await this.ownedJob('designJob', data?.jobId, client);
    if (!existing || existing.status === 'COMPLETED') { this.logger.warn(`design_rendered rejected: ${data?.jobId}`); return; }
    if (await this.isDuplicate('design_rendered', data, client)) return;
    try {
      const updateData: any = { status: 'READY' };
      const printPath = this.safeRelPath(data.printFilePath, ['.pdf']);
      const previewPath = this.safeRelPath(data.previewImagePath, ['.jpg', '.jpeg', '.png']);
      if (printPath) updateData.printFilePath = printPath;
      if (previewPath) updateData.previewImagePath = previewPath;

      const job = await this.prisma.designJob.update({
        where: { id: data.jobId },
        data: updateData,
      });
      if (updateData.printFilePath) {
        await this.dispatchIfPaid(job, updateData.printFilePath, 'DESIGN_STUDIO');
      }
      this.server.to(client.data.deviceId).emit(`design_job:${data.jobId}:status`, { status: 'READY', job: decimalsToNumbers(job) });
      if (data.token) {
        this.server.to(client.data.deviceId).emit(`design_job:token:${data.token}:status`, { status: 'READY', job: decimalsToNumbers(job) });
      }
    } catch (error) {
      this.logger.error(`Error updating design_rendered: ${error.message}`);
    }
  }

  @SubscribeMessage('design_render_failed')
  async handleDesignRenderFailed(
    @MessageBody()
    data: { jobId: string; token?: string; error?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const existingFailed = await this.ownedJob('designJob', data?.jobId, client);
    if (!existingFailed || existingFailed.status === 'COMPLETED') return;
    if (await this.isDuplicate('design_render_failed', data, client)) return;
    this.logger.error(`Design render failed: ${data.jobId} - ${data.error}`);
    try {
      const job = await this.prisma.designJob.update({
        where: { id: data.jobId },
        data: { status: 'FAILED' },
      });

      this.server.to(client.data.deviceId).emit(`design_job:${data.jobId}:status`, { status: 'FAILED', error: data.error, job: decimalsToNumbers(job) });
      if (data.token) {
        this.server.to(client.data.deviceId).emit(`design_job:token:${data.token}:status`, { status: 'FAILED', error: data.error, job: decimalsToNumbers(job) });
      }
    } catch (error) {
      this.logger.error(`Error updating design_render_failed: ${error.message}`);
    }
  }

  // ─── Document Studio Events ───────────────────────────────────────────────
  @SubscribeMessage('document_rendered')
  async handleDocumentRendered(
    @MessageBody()
    data: {
      jobId: string;
      token?: string;
      outputFilePath?: string;
      pageCount?: number;
    },
    @ConnectedSocket() client: Socket,
  ) {
    const existing = await this.ownedJob('documentJob', data?.jobId, client);
    if (!existing || existing.status === 'COMPLETED') { this.logger.warn(`document_rendered rejected: ${data?.jobId}`); return; }
    if (await this.isDuplicate('document_rendered', data, client)) return;
    try {
      const updateData: any = { status: 'READY' };
      const outPath = this.safeRelPath(data.outputFilePath, ['.pdf']);
      if (outPath) updateData.outputFilePath = outPath;
      // Actual rendered pages (price was estimated from client pageCount;
      // record truth for admin/reprint pricing).
      const pages = Math.floor(Number(data.pageCount));
      if (Number.isFinite(pages) && pages >= 1 && pages <= 500) {
        updateData.pageCount = pages;
      }

      const job = await this.prisma.documentJob.update({
        where: { id: data.jobId },
        data: updateData,
      });
      if (updateData.outputFilePath) {
        await this.dispatchIfPaid(job, updateData.outputFilePath, 'DOCUMENT_SERVICE');
      }
      this.server.to(client.data.deviceId).emit(`document_job:${data.jobId}:status`, { status: 'READY', job: decimalsToNumbers(job) });
      if (data.token) {
        this.server.to(client.data.deviceId).emit(`document_job:token:${data.token}:status`, { status: 'READY', job: decimalsToNumbers(job) });
      }
    } catch (error) {
      this.logger.error(`Error updating document_rendered: ${error.message}`);
    }
  }

  @SubscribeMessage('document_render_failed')
  async handleDocumentRenderFailed(
    @MessageBody()
    data: { jobId: string; token?: string; error?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const existingFailed = await this.ownedJob('documentJob', data?.jobId, client);
    if (!existingFailed || existingFailed.status === 'COMPLETED') return;
    if (await this.isDuplicate('document_render_failed', data, client)) return;
    this.logger.error(`Document render failed: ${data.jobId} - ${data.error}`);
    try {
      const job = await this.prisma.documentJob.update({
        where: { id: data.jobId },
        data: { status: 'FAILED' },
      });

      this.server.to(client.data.deviceId).emit(`document_job:${data.jobId}:status`, { status: 'FAILED', error: data.error, job: decimalsToNumbers(job) });
      if (data.token) {
        this.server.to(client.data.deviceId).emit(`document_job:token:${data.token}:status`, { status: 'FAILED', error: data.error, job: decimalsToNumbers(job) });
      }
    } catch (error) {
      this.logger.error(`Error updating document_render_failed: ${error.message}`);
    }
  }

  // ─── Template Studio Events ───────────────────────────────────────────────
  @SubscribeMessage('template_rendered')
  async handleTemplateRendered(
    @MessageBody()
    data: {
      jobId: string;
      token?: string;
      slug?: string;
      printFilePath?: string;
      outputFilePath?: string;
      format?: string;
      paper?: string;
      orientation?: string;
    },
    @ConnectedSocket() client: Socket,
  ) {
    const existing = await this.ownedJob('templateJob', data?.jobId, client);
    if (!existing || existing.status === 'COMPLETED') {
      this.logger.warn(`template_rendered rejected: ${data?.jobId}`);
      return;
    }
    if (await this.isDuplicate('template_rendered', data, client)) return;
    try {
      const rawPath = data.printFilePath || data.outputFilePath;
      const pdfPath = this.safeRelPath(rawPath, ['.pdf']);
      // Agent HTML fallback (Chromium unavailable) is not printable:
      // fail honestly instead of dispatching HTML to the printer.
      const isHtml = String(data.format || '').toLowerCase() === 'html' ||
        /\.html?$/i.test(String(rawPath || ''));
      if (isHtml || !pdfPath) {
        if (existing.status !== 'READY') {
          await (this.prisma as any).templateJob.update({
            where: { id: data.jobId },
            data: {
              status: 'FAILED',
              error: 'Agent rendered HTML fallback, not a printable PDF',
            },
          });
          if (existing.orderId) {
            await this.prisma.order.updateMany({
              where: {
                id: existing.orderId,
                paymentStatus: 'COMPLETED',
                printStatus: { in: ['QUEUED', 'WAITING_FOR_PAYMENT'] },
              },
              data: { printStatus: 'FAILED' },
            }).catch(() => null);
          }
        }
        this.server.to(client.data.deviceId)
          .emit(`template_job:${data.jobId}:status`, { status: 'FAILED' });
        return;
      }
      const job = await (this.prisma as any).templateJob.update({
        where: { id: data.jobId },
        data: { status: 'READY', outputFilePath: pdfPath, error: null },
      });
      // Duplicate template_rendered events are safe: dispatchIfPaid
      // refuses orders already PRINTING/COMPLETED.
      await this.dispatchIfPaid(job, pdfPath, 'TEMPLATE_STUDIO');
      this.server.to(client.data.deviceId)
        .emit(`template_job:${data.jobId}:status`, { status: 'READY', job: decimalsToNumbers(job) });
      if (data.token) {
        this.server.to(client.data.deviceId)
          .emit(`template_job:token:${data.token}:status`, { status: 'READY', job: decimalsToNumbers(job) });
      }
    } catch (error) {
      this.logger.error(`Error updating template_rendered: ${error.message}`);
    }
  }

  @SubscribeMessage('template_render_failed')
  async handleTemplateRenderFailed(
    @MessageBody()
    data: { jobId: string; token?: string; error?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const existing = await this.ownedJob('templateJob', data?.jobId, client);
    // READY/COMPLETED already produced a printable file; a late failure
    // event must not downgrade it.
    if (!existing || ['READY', 'PRINTING', 'COMPLETED'].includes(existing.status)) return;
    if (await this.isDuplicate('template_render_failed', data, client)) return;
    this.logger.error(`Template render failed: ${data.jobId} - ${data.error}`);
    try {
      const job = await (this.prisma as any).templateJob.update({
        where: { id: data.jobId },
        data: {
          status: 'FAILED',
          error: String(data.error || 'Render failed').slice(0, 1000),
        },
      });
      if (existing.orderId) {
        await this.prisma.order.updateMany({
          where: {
            id: existing.orderId,
            paymentStatus: 'COMPLETED',
            printStatus: { in: ['QUEUED', 'WAITING_FOR_PAYMENT'] },
          },
          data: { printStatus: 'FAILED' },
        }).catch(() => null);
      }
      this.server.to(client.data.deviceId)
        .emit(`template_job:${data.jobId}:status`,
          { status: 'FAILED', error: data.error, job: decimalsToNumbers(job) });
      if (data.token) {
        this.server.to(client.data.deviceId)
          .emit(`template_job:token:${data.token}:status`,
            { status: 'FAILED', error: data.error, job: decimalsToNumbers(job) });
      }
    } catch (error) {
      this.logger.error(`Error updating template_render_failed: ${error.message}`);
    }
  }

  // ─── Print Completed Event ────────────────────────────────────────────────
  @SubscribeMessage('print_completed')
  async handlePrintCompleted(
    @MessageBody()
    data: {
      jobId?: string;
      orderId?: string;
      token?: string;
      serviceType?: string;
      status?: string;
    },
    @ConnectedSocket() client: Socket,
  ) {
    // Only the owning authenticated kiosk may complete its own
    // jobs/orders (previously any socket could complete anything).
    const deviceId = client?.data?.deviceId;
    if (!deviceId || !data) return;
    if (await this.isDuplicate('print_completed', data, client)) {
      return { success: true, duplicate: true };
    }
    try {
      const modelByPrefix: Record<string, string> = {
        PH: 'photoJob', DS: 'designJob', DC: 'documentJob', TP: 'templateJob',
      };
      const modelByService: Record<string, string> = {
        PHOTO_STUDIO: 'photoJob', DESIGN_STUDIO: 'designJob',
        DOCUMENT_SERVICE: 'documentJob', TEMPLATE_STUDIO: 'templateJob',
      };
      const completeJob = async (model: string, where: any) => {
        const job = await (this.prisma as any)[model]
          ?.findUnique({ where }).catch(() => null);
        if (!job || job.kioskId !== deviceId) return;
        if (model === 'photoJob' && job.status === 'REJECTED') return;
        await (this.prisma as any)[model].update({
          where: { id: job.id }, data: { status: 'COMPLETED' },
        }).catch(() => null);
      };
      if (data.token) {
        const model = modelByPrefix[String(data.token).slice(0, 2).toUpperCase()];
        if (model) await completeJob(model, { token: String(data.token).toUpperCase() });
      }
      if (data.jobId && data.serviceType && modelByService[data.serviceType]) {
        await completeJob(modelByService[data.serviceType], { id: data.jobId });
      }
      if (data.orderId) {
        const order = await this.prisma.order.findUnique({
          where: { id: data.orderId },
          select: { kioskId: true, paymentStatus: true },
        }).catch(() => null);
        if (order && order.kioskId === deviceId &&
            order.paymentStatus === 'COMPLETED') {
          await this.prisma.order.update({
            where: { id: data.orderId },
            data: { printStatus: 'COMPLETED' },
          }).catch(() => null);
          await (this.prisma as any).printJob?.updateMany({
            where: { orderId: data.orderId,
              status: { in: ['QUEUED', 'SENT', 'ACKED'] } },
            data: { status: 'PRINTED', printedAt: new Date() },
          }).catch(() => null);
        }
      }
      this.server.to(deviceId).emit('print:job_completed', data);
    } catch (error) {
      this.logger.error(`Error handling print_completed: ${error.message}`);
    }
  }

  // ─── Print Failed Event ───────────────────────────────────────────────────
  // Agent emits print_failed on jam/paper-out/unverified outcome.
  // (Previously no handler existed: the order stayed PRINTING forever.)
  @SubscribeMessage('print_failed')
  async handlePrintFailed(
    @MessageBody()
    data: {
      jobId?: string;
      orderId?: string;
      token?: string;
      serviceType?: string;
      status?: string;
      error?: string;
      needsCheck?: boolean;
    },
    @ConnectedSocket() client: Socket,
  ) {
    const deviceId = client?.data?.deviceId;
    if (!deviceId || !data?.orderId) return;
    if (await this.isDuplicate('print_failed', data, client)) {
      return { success: true, duplicate: true };
    }
    const order = await this.prisma.order.findUnique({
      where: { id: data.orderId },
      select: { kioskId: true, paymentStatus: true, printStatus: true },
    }).catch(() => null);
    if (!order || order.kioskId !== deviceId) {
      this.logger.warn(`print_failed rejected for order ${data.orderId}`);
      return;
    }
    // A completed print is never rewound by a late failure event.
    if (order.printStatus === 'COMPLETED') return;
    await this.prisma.order.updateMany({
      where: {
        id: data.orderId,
        printStatus: { in: ['QUEUED', 'PRINTING', 'WAITING_FOR_PAYMENT'] },
      },
      data: { printStatus: 'FAILED' },
    }).catch(() => null);
    await (this.prisma as any).printJob?.updateMany({
      where: {
        orderId: data.orderId,
        status: { in: ['QUEUED', 'SENT', 'ACKED'] },
      },
      data: {
        status: 'FAILED',
        lastError: String(data.error || 'Print failed').slice(0, 1000),
      },
    }).catch(() => null);
    this.server.to(deviceId)
      .emit(`order:${data.orderId}:status`, { status: 'FAILED' });
    return { success: true };
  }

  // ─── Offline Sync: Kiosk sends unsynced offline jobs upon reconnect ─────────
  @SubscribeMessage('sync_job')
  async handleSyncJob(
    @MessageBody()
    data: {
      id: string;
      token: string;
      type: string;
      customer_phone?: string;
      customer_name?: string;
      data?: any;
      file_paths?: any;
      status?: string;
      created_at?: string;
      deviceId?: string;
    },
    @ConnectedSocket() client: Socket,
  ) {
    this.logger.log(`📥 Received sync_job from kiosk: [${data?.token}] (${data?.type})`);
    if (await this.isDuplicate('sync_job', data, client)) {
      client.emit('sync_job_ack', { token: data?.token, id: data?.id,
        success: true, duplicate: true });
      return;
    }
    try {
      const knownType = ['photo', 'design', 'document'].includes(String(data?.type)) ||
        /^(PH|DS|DC)-/.test(String(data?.token || ''));
      if (!data?.token || typeof data.token !== 'string' || !knownType) {
        // Never ACK success for a job we did not store: the agent
        // would mark it synced and the record would be lost.
        client.emit('sync_job_ack', { token: data?.token, id: data?.id,
          success: false, error: 'unknown sync_job type or missing token' });
        return;
      }
      let customerId: string | undefined = undefined;
      if (data.customer_phone) {
        let phone: string;
        try { phone = normalizeBdPhoneNumber(String(data.customer_phone)); }
        catch { phone = ''; }
        if (phone) {
        const customer = await this.prisma.customer.upsert({
          where: { phone },
          update: {
            name: data.customer_name || undefined,
            lastVisitAt: new Date(),
          },
          create: {
            phone,
            name: data.customer_name || null,
            lastVisitAt: new Date(),
          },
        });
        customerId = customer.id;
        }
      }

      // Upsert based on service type
      const jobData = data.data || {};
      const filePaths = data.file_paths || {};
      const kioskDeviceId = client.data.deviceId;
      if (!kioskDeviceId) {
        client.emit('sync_job_ack', { token: data.token, id: data.id,
          success: false, error: 'unauthenticated kiosk' });
        return;
      }
      // Agent-reported paths must stay inside uploads/ (same rule as
      // render events); unsafe paths are dropped, not stored.
      const imgExts = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
      for (const k of Object.keys(filePaths)) {
        const safe = this.safeRelPath(filePaths[k], imgExts);
        if (safe) filePaths[k] = safe; else delete filePaths[k];
      }
      const clampInt = (v: any, d: number, max: number) =>
        Math.min(max, Math.max(1, Math.floor(Number(v)) || d));
      const clampMoney = (v: any, d: number) => {
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? Math.min(n, 1000000) : d;
      };
      jobData.copyCount = clampInt(jobData.copyCount, 1, 10000);
      jobData.pageCount = clampInt(jobData.pageCount, 1, 500);
      if (jobData.unitPrice !== undefined) jobData.unitPrice = clampMoney(jobData.unitPrice, 20);
      if (jobData.totalAmount !== undefined) jobData.totalAmount = clampMoney(jobData.totalAmount, 20);
      if (!['GLOSSY', 'MATTE', 'PLAIN'].includes(jobData.paperType)) jobData.paperType = 'GLOSSY';
      const DESIGN_SERVICES = ['VISITING_CARD','ID_CARD_STUDENT','ID_CARD_OFFICE','BANNER','POSTER','LEAFLET','WEDDING_CARD','MILAD_CARD','CASH_MEMO','INVOICE'];
      if (!DESIGN_SERVICES.includes(jobData.serviceType)) jobData.serviceType = 'VISITING_CARD';
      const DOC_TYPES = ['CV_RESUME','BIODATA','LEGAL_DEED','AFFIDAVIT','GENERAL_TYPING','GOVT_FORM'];
      if (!DOC_TYPES.includes(jobData.docType)) jobData.docType = 'CV_RESUME';
      const createdAt = data.created_at && !isNaN(Date.parse(data.created_at))
        ? new Date(data.created_at) : new Date();
      // A token belonging to another kiosk must not be hijacked.
      const syncModel = (data.type === 'photo' || data.token.startsWith('PH-')) ? 'photoJob'
        : (data.type === 'design' || data.token.startsWith('DS-')) ? 'designJob' : 'documentJob';
      const existingSync = await (this.prisma as any)[syncModel]
        ?.findUnique({ where: { token: data.token }, select: { kioskId: true } })
        .catch(() => null);
      if (existingSync && existingSync.kioskId !== kioskDeviceId) {
        client.emit('sync_job_ack', { token: data.token, id: data.id,
          success: false, error: 'token belongs to another kiosk' });
        return;
      }
      const isPhotoSync = data.type === 'photo' || data.token?.startsWith('PH-');
      const syncStatus = ['READY', 'COMPLETED', 'FAILED', 'PRINTING',
        ...(isPhotoSync ? ['NEEDS_REVIEW'] : [])]
        .includes(String(data.status)) ? data.status : 'COMPLETED';

      // Ensure Kiosk exists
      await this.prisma.kiosk.upsert({
        where: { deviceId: kioskDeviceId },
        update: { lastHeartbeat: new Date() },
        create: {
          deviceId: kioskDeviceId,
          name: `Kiosk ${kioskDeviceId}`,
          status: 'ONLINE',
          commissionRate: NEW_SHOP_COMMISSION,
        },
      });

      if (data.type === 'photo' || data.token?.startsWith('PH-')) {
        // Operator gate wins over agent sync: a flagged/rejected photo
        // must not be flipped back to READY/COMPLETED by a re-sync.
        const existingPhoto = await this.prisma.photoJob.findUnique({
          where: { token: data.token }, select: { status: true },
        }).catch(() => null);
        const gated = ['NEEDS_REVIEW', 'REJECTED']
          .includes(String((existingPhoto as any)?.status));
        await this.prisma.photoJob.upsert({
          where: { token: data.token },
          update: {
            status: (gated ? (existingPhoto as any).status : syncStatus) as any,
            processedImagePath: filePaths.processed || filePaths.processedImagePath || undefined,
            sheetImagePath: filePaths.sheet || filePaths.sheetImagePath || undefined,
            thumbnailPath: filePaths.thumb || filePaths.thumbnailPath || undefined,
          },
          create: {
            token: data.token,
            kioskId: kioskDeviceId,
            customerId,
            originalImagePath:
              filePaths.original || filePaths.originalImagePath || 'photos/originals/offline_uploaded.jpg',
            processedImagePath: filePaths.processed || filePaths.processedImagePath || null,
            sheetImagePath: filePaths.sheet || filePaths.sheetImagePath || null,
            thumbnailPath: filePaths.thumb || filePaths.thumbnailPath || null,
            layoutPreset: jobData.layoutPreset || '4_passport',
            paperType: jobData.paperType || 'GLOSSY',
            copyCount: jobData.copyCount || 1,
            unitPrice: jobData.unitPrice || 20,
            totalAmount: jobData.totalAmount || 20,
            status: syncStatus as any,
            createdAt,
          },
        });
      } else if (data.type === 'design' || data.token?.startsWith('DS-')) {
        await this.prisma.designJob.upsert({
          where: { token: data.token },
          update: {
            status: syncStatus as any,
            printFilePath: filePaths.print || filePaths.printFilePath || undefined,
            previewImagePath: filePaths.preview || filePaths.previewImagePath || undefined,
          },
          create: {
            token: data.token,
            kioskId: kioskDeviceId,
            customerId,
            templateId: jobData.templateId || 'offline-template',
            templateName: jobData.templateName || 'Offline Graphic Design',
            serviceType: jobData.serviceType || 'VISITING_CARD',
            designData: jobData.designData || {},
            printFilePath: filePaths.print || filePaths.printFilePath || null,
            previewImagePath: filePaths.preview || filePaths.previewImagePath || null,
            paperSize: jobData.paperSize || 'A4',
            copyCount: jobData.copyCount || 1,
            unitPrice: jobData.unitPrice || 50,
            totalAmount: jobData.totalAmount || 50,
            status: syncStatus as any,
            createdAt,
          },
        });
      } else if (data.type === 'document' || data.token?.startsWith('DC-')) {
        await this.prisma.documentJob.upsert({
          where: { token: data.token },
          update: {
            status: syncStatus as any,
            outputFilePath: filePaths.output || filePaths.outputFilePath || undefined,
          },
          create: {
            token: data.token,
            kioskId: kioskDeviceId,
            customerId,
            docType: jobData.docType || 'CV_RESUME',
            docData: jobData.docData || {},
            outputFilePath: filePaths.output || filePaths.outputFilePath || null,
            pageCount: jobData.pageCount || 1,
            copyCount: jobData.copyCount || 1,
            totalAmount: jobData.totalAmount || 10,
            status: syncStatus as any,
            createdAt,
          },
        });
      }

      // Send ACK back so client can mark synced = 1
      client.emit('sync_job_ack', {
        token: data.token,
        id: data.id,
        success: true,
      });
      this.logger.log(`✅ sync_job processed and ACK emitted: [${data.token}]`);
    } catch (err: any) {
      this.logger.error(`❌ Failed processing sync_job [${data.token}]: ${err.message}`);
      client.emit('sync_job_ack', {
        token: data.token,
        id: data.id,
        success: false,
        error: err.message,
      });
    }
  }

  // ─── Emit To Kiosk Helper ─────────────────────────────────────────────────
  emitToKiosk(deviceId: string, event: string, payload: any): boolean {
    const online = this.kioskSockets.has(deviceId);
    this.server.to(deviceId).emit(event, payload);
    this.logger.log(`Emitted [${event}] to Kiosk: ${deviceId} (online=${online})`);
    return online;
  }

  // ─── Send Print Job to Kiosk ──────────────────────────────────────────────
  // Payment complete hole Order Service ei method call korbe

  @SubscribeMessage('print:ack')
  async handlePrintAck(
    @MessageBody() data: { orderId: string },
    @ConnectedSocket() client: Socket,
  ) {
    if (await this.isDuplicate('print:ack', data, client)) {
      return { success: true, duplicate: true };
    }
    const pending = this.pendingAcks.get(data?.orderId);
    if (pending && pending.deviceId === client.data.deviceId) {
      if (pending.timer) clearTimeout(pending.timer);
      this.pendingAcks.delete(data.orderId);
      await this.prisma.order.updateMany({
        where: { id: data.orderId, printStatus: 'QUEUED' },
        data: { printStatus: 'PRINTING' },
      }).catch(() => null);
      await (this.prisma as any).printJob?.updateMany({
        where: { orderId: data.orderId, status: { in: ['QUEUED', 'SENT'] } },
        data: { status: 'ACKED', ackAt: new Date() },
      }).catch(() => null);
      this.logger.log(`Print job ACK: ${data.orderId}`);
    }
    return { success: true };
  }

  sendPrintJob(deviceId: string, orderData: any): boolean {
    const socketId = this.kioskSockets.get(deviceId);
    if (!socketId) {
      this.logger.warn(`Kiosk NOT connected: ${deviceId} (order stays QUEUED for pending poll)`);
      return false;
    }
    const payload = { ...orderData, jobId: orderData.orderId, ackRequired: true, attempt: 1,
      ...(orderData.totalAmount !== undefined
        ? { totalAmount: money(orderData.totalAmount) } : {}) };
    (this.prisma as any).printJob?.updateMany({
      where: { orderId: orderData.orderId, status: 'QUEUED' },
      data: { status: 'SENT', attempts: { increment: 1 },
              nextRetryAt: new Date(Date.now() + 30000) },
    }).catch(() => null);
    this.server.to(socketId).emit('print:new-job', payload);
    this.logger.log(`Print job sent to Kiosk: ${deviceId} | Order: ${orderData.orderId}`);
    // Retry up to 3 times if the agent never ACKs (in-memory; durable
    // queue/retry across restarts needs a migration — pending poll covers it).
    if (orderData.orderId) {
      const previous = this.pendingAcks.get(orderData.orderId);
      if (previous?.timer) clearTimeout(previous.timer);
      const entry = { deviceId, payload, attempts: 1, timer: undefined as NodeJS.Timeout | undefined };
      const schedule = () => {
        entry.timer = setTimeout(() => {
          if (!this.pendingAcks.has(orderData.orderId)) return;
          if (entry.attempts >= 3) {
            this.logger.warn(`Print job ${orderData.orderId}: no ACK after 3 attempts, stays QUEUED`);
            this.pendingAcks.delete(orderData.orderId);
            return;
          }
          entry.attempts += 1;
          const sid = this.kioskSockets.get(deviceId);
          if (sid) this.server.to(sid).emit('print:new-job', { ...payload, attempt: entry.attempts });
          schedule();
        }, 30000);
        entry.timer.unref?.();
      };
      this.pendingAcks.set(orderData.orderId, entry);
      schedule();
    }
    return true;
  }

  // ─── Check Kiosk Online ───────────────────────────────────────────────────

  isKioskOnline(deviceId: string): boolean {
    return this.kioskSockets.has(deviceId);
  }

  // ─── Get All Online Kiosks ────────────────────────────────────────────────

  getOnlineKiosks(): string[] {
    return Array.from(this.kioskSockets.keys());
  }
}
