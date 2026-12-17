import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { timingSafeEqualStr } from '../../shared/guards/kiosk-auth.guard';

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
export class PrintGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(PrintGateway.name);
  private kioskSockets = new Map<string, string>();
  /** In-memory ack tracking; durable queue needs a DB migration (see report). */
  private pendingAcks = new Map<string, { deviceId: string; payload: any; attempts: number; timer?: NodeJS.Timeout }>();

  constructor(private readonly prisma: PrismaService) { }

  // ─── Connection Events (with Authentication) ─────────────────────────────
  async handleConnection(client: Socket) {
    const token = client.handshake.auth?.token ||
      client.handshake.headers?.['x-kiosk-token'];
    const deviceId = client.handshake.auth?.deviceId ||
      client.handshake.query?.deviceId;

    // Kiosk auth is REQUIRED: deviceId + matching per-device apiSecret.
    const reject = (reason: string) => {
      this.logger.warn(`Kiosk WS rejected (${reason}): ${client.id}`);
      client.emit('auth_error', { success: false, error: reason });
      client.disconnect(true);
    };
    if (!deviceId) return reject('deviceId is required');
    if (!token) return reject('kiosk token is required');
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId: String(deviceId) } });
    if (!kiosk) return reject('unknown kiosk');
    if (!kiosk.apiSecret) return reject('kiosk secret not provisioned; admin must rotate/provision it');
    if (!timingSafeEqualStr(String(token), kiosk.apiSecret)) return reject('invalid kiosk token');

    client.data.deviceId = String(deviceId);
    this.logger.log(`Kiosk connected: ${client.id} (device: ${deviceId})`);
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
    @MessageBody() data: { deviceId: string; name?: string; printers: any[] },
    @ConnectedSocket() client: Socket,
  ) {
    const { deviceId, name, printers } = data;
    if (!client.data.deviceId || client.data.deviceId !== deviceId) {
      client.emit('kiosk:registered', { success: false, error: 'deviceId does not match authenticated kiosk' });
      client.disconnect(true);
      return;
    }
    this.kioskSockets.set(deviceId, client.id);
    client.join(deviceId);

    try {
      // QR Code URL Generate koro (Frontend link)
      // Vercel-e deploy korle oboshoy FRONTEND_URL environment variable set korte hobe
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
      const scanUrl = `${frontendUrl.replace(/\/$/, '')}/upload?kiosk=${deviceId}`;
      const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(scanUrl)}`;

      this.logger.log(`Generated QR for Kiosk ${deviceId}: ${scanUrl}`);

      // ১. Kiosk Upsert (Thakle update, na thakle create)
      const kiosk = await this.prisma.kiosk.upsert({
        where: { deviceId },
        update: {
          lastHeartbeat: new Date(),
          status: 'ONLINE',
          qrCodeUrl // Update QR code if changed
        },
        create: {
          deviceId,
          name: name || `Kiosk ${deviceId}`,
          status: 'ONLINE',
          qrCodeUrl,
          paperLevel: 100,
          inkLevel: 100,
        },
      });

      // ২. Printers Sync
      if (printers && printers.length > 0) {
        for (const p of printers) {
          await this.prisma.printer.upsert({
            where: {
              kioskId_windowsName: {
                kioskId: kiosk.id,
                windowsName: p.windowsName,
              },
            },
            update: {
              supportsColor: !!p.supportsColor,
              supportsBW: !!p.supportsBW,
              isActive: true,
              driverName: p.driverName || null,
              portName: p.portName || null,
              isNetwork: !!p.isNetwork,
            },
            create: {
              windowsName: p.windowsName,
              displayName: p.displayName || p.windowsName,
              supportsColor: !!p.supportsColor,
              supportsBW: !!p.supportsBW,
              isActive: true,
              driverName: p.driverName || null,
              portName: p.portName || null,
              isNetwork: !!p.isNetwork,
              kiosk: { connect: { id: kiosk.id } },
            },
          });
        }
      }

      this.logger.log(`Kiosk Sync: ${deviceId} | ${printers.length} Printers`);

      client.emit('kiosk:registered', {
        success: true,
        kioskId: kiosk.id,
        message: 'Kiosk and printers synchronized successfully',
      });
    } catch (error) {
      this.logger.error(`Registration failed: ${error.message}`);
      client.emit('kiosk:registered', { success: false, error: error.message });
    }
  }

  // ─── Print Status Update ──────────────────────────────────────────────────
  // Agent jakhon print sesh kore, ei event pathay

  @SubscribeMessage('print:status')
  async handlePrintStatus(
    @MessageBody()
    data: { orderId: string; status: string; deviceId: string },
    @ConnectedSocket() _client: Socket,
  ) {
    this.logger.log(
      `Print status update - Order: ${data.orderId} | Status: ${data.status}`,
    );

    try {
      // ডাটাবেজে স্ট্যাটাস আপডেট করা জরুরি
      await this.prisma.order.update({
        where: { id: data.orderId },
        data: { printStatus: data.status as any },
      });

      // ফ্রন্টএন্ডে সকেট মেসেজ পাঠানো
      this.server.emit(`order:${data.orderId}:status`, { status: data.status });
    } catch (error) {
      this.logger.error(`Failed to update order status: ${error.message}`);
    }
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
    },
    @ConnectedSocket() _client: Socket,
  ) {
    this.logger.log(`Photo job processed: ${data.jobId} (${data.token || ''})`);
    try {
      const updateData: any = {
        status: 'READY',
      };
      if (data.processedImagePath) updateData.processedImagePath = data.processedImagePath;
      if (data.sheetImagePath) updateData.sheetImagePath = data.sheetImagePath;
      if (data.thumbnailPath) updateData.thumbnailPath = data.thumbnailPath;

      const job = await this.prisma.photoJob.update({
        where: { id: data.jobId },
        data: updateData,
      });

      this.server.emit(`photo_job:${data.jobId}:status`, { status: 'READY', job });
      if (data.token) {
        this.server.emit(`photo_job:token:${data.token}:status`, { status: 'READY', job });
      }
    } catch (error) {
      this.logger.error(`Error updating photo_job_processed: ${error.message}`);
    }
  }

  @SubscribeMessage('photo_job_failed')
  async handlePhotoJobFailed(
    @MessageBody()
    data: { jobId: string; token?: string; error?: string },
    @ConnectedSocket() _client: Socket,
  ) {
    this.logger.error(`Photo job failed: ${data.jobId} - ${data.error}`);
    try {
      const job = await this.prisma.photoJob.update({
        where: { id: data.jobId },
        data: { status: 'FAILED' },
      });

      this.server.emit(`photo_job:${data.jobId}:status`, { status: 'FAILED', error: data.error, job });
      if (data.token) {
        this.server.emit(`photo_job:token:${data.token}:status`, { status: 'FAILED', error: data.error, job });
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
    @ConnectedSocket() _client: Socket,
  ) {
    this.logger.log(`Design job rendered: ${data.jobId} (${data.token || ''})`);
    try {
      const updateData: any = {
        status: 'READY',
      };
      if (data.printFilePath) updateData.printFilePath = data.printFilePath;
      if (data.previewImagePath) updateData.previewImagePath = data.previewImagePath;

      const job = await this.prisma.designJob.update({
        where: { id: data.jobId },
        data: updateData,
      });

      this.server.emit(`design_job:${data.jobId}:status`, { status: 'READY', job });
      if (data.token) {
        this.server.emit(`design_job:token:${data.token}:status`, { status: 'READY', job });
      }
    } catch (error) {
      this.logger.error(`Error updating design_rendered: ${error.message}`);
    }
  }

  @SubscribeMessage('design_render_failed')
  async handleDesignRenderFailed(
    @MessageBody()
    data: { jobId: string; token?: string; error?: string },
    @ConnectedSocket() _client: Socket,
  ) {
    this.logger.error(`Design render failed: ${data.jobId} - ${data.error}`);
    try {
      const job = await this.prisma.designJob.update({
        where: { id: data.jobId },
        data: { status: 'FAILED' },
      });

      this.server.emit(`design_job:${data.jobId}:status`, { status: 'FAILED', error: data.error, job });
      if (data.token) {
        this.server.emit(`design_job:token:${data.token}:status`, { status: 'FAILED', error: data.error, job });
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
    },
    @ConnectedSocket() _client: Socket,
  ) {
    this.logger.log(`Document job rendered: ${data.jobId} (${data.token || ''})`);
    try {
      const updateData: any = {
        status: 'READY',
      };
      if (data.outputFilePath) updateData.outputFilePath = data.outputFilePath;

      const job = await this.prisma.documentJob.update({
        where: { id: data.jobId },
        data: updateData,
      });

      this.server.emit(`document_job:${data.jobId}:status`, { status: 'READY', job });
      if (data.token) {
        this.server.emit(`document_job:token:${data.token}:status`, { status: 'READY', job });
      }
    } catch (error) {
      this.logger.error(`Error updating document_rendered: ${error.message}`);
    }
  }

  @SubscribeMessage('document_render_failed')
  async handleDocumentRenderFailed(
    @MessageBody()
    data: { jobId: string; token?: string; error?: string },
    @ConnectedSocket() _client: Socket,
  ) {
    this.logger.error(`Document render failed: ${data.jobId} - ${data.error}`);
    try {
      const job = await this.prisma.documentJob.update({
        where: { id: data.jobId },
        data: { status: 'FAILED' },
      });

      this.server.emit(`document_job:${data.jobId}:status`, { status: 'FAILED', error: data.error, job });
      if (data.token) {
        this.server.emit(`document_job:token:${data.token}:status`, { status: 'FAILED', error: data.error, job });
      }
    } catch (error) {
      this.logger.error(`Error updating document_render_failed: ${error.message}`);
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
    @ConnectedSocket() _client: Socket,
  ) {
    this.logger.log(`Print completed notification received: ${JSON.stringify(data)}`);
    try {
      if (data.token) {
        const prefix = data.token.slice(0, 2).toUpperCase();
        if (prefix === 'PH') {
          await this.prisma.photoJob.update({
            where: { token: data.token },
            data: { status: 'COMPLETED' },
          }).catch(() => null);
        } else if (prefix === 'DS') {
          await this.prisma.designJob.update({
            where: { token: data.token },
            data: { status: 'COMPLETED' },
          }).catch(() => null);
        } else if (prefix === 'DC') {
          await this.prisma.documentJob.update({
            where: { token: data.token },
            data: { status: 'COMPLETED' },
          }).catch(() => null);
        }
      }

      if (data.jobId) {
        if (data.serviceType === 'PHOTO_STUDIO') {
          await this.prisma.photoJob.update({
            where: { id: data.jobId },
            data: { status: 'COMPLETED' },
          }).catch(() => null);
        } else if (data.serviceType === 'DESIGN_STUDIO') {
          await this.prisma.designJob.update({
            where: { id: data.jobId },
            data: { status: 'COMPLETED' },
          }).catch(() => null);
        } else if (data.serviceType === 'DOCUMENT_SERVICE') {
          await this.prisma.documentJob.update({
            where: { id: data.jobId },
            data: { status: 'COMPLETED' },
          }).catch(() => null);
        }
      }

      if (data.orderId) {
        await this.prisma.order.update({
          where: { id: data.orderId },
          data: { printStatus: 'COMPLETED' },
        }).catch(() => null);
      }

      this.server.emit('print:job_completed', data);
    } catch (error) {
      this.logger.error(`Error handling print_completed: ${error.message}`);
    }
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
    this.logger.log(`📥 Received sync_job from kiosk: [${data.token}] (${data.type})`);
    try {
      let customerId: string | undefined = undefined;
      if (data.customer_phone) {
        const phone = data.customer_phone.trim();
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

      // Upsert based on service type
      const jobData = data.data || {};
      const filePaths = data.file_paths || {};
      const kioskDeviceId =
        data.deviceId ||
        Array.from(this.kioskSockets.entries()).find(([_, sId]) => sId === client.id)?.[0] ||
        'default-kiosk';

      // Ensure Kiosk exists
      await this.prisma.kiosk.upsert({
        where: { deviceId: kioskDeviceId },
        update: { lastHeartbeat: new Date() },
        create: {
          deviceId: kioskDeviceId,
          name: `Kiosk ${kioskDeviceId}`,
          status: 'ONLINE',
        },
      });

      if (data.type === 'photo' || data.token?.startsWith('PH-')) {
        await this.prisma.photoJob.upsert({
          where: { token: data.token },
          update: {
            status: (data.status as any) || 'COMPLETED',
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
            status: (data.status as any) || 'COMPLETED',
            createdAt: data.created_at ? new Date(data.created_at) : new Date(),
          },
        });
      } else if (data.type === 'design' || data.token?.startsWith('DS-')) {
        await this.prisma.designJob.upsert({
          where: { token: data.token },
          update: {
            status: (data.status as any) || 'COMPLETED',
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
            status: (data.status as any) || 'COMPLETED',
            createdAt: data.created_at ? new Date(data.created_at) : new Date(),
          },
        });
      } else if (data.type === 'document' || data.token?.startsWith('DC-')) {
        await this.prisma.documentJob.upsert({
          where: { token: data.token },
          update: {
            status: (data.status as any) || 'COMPLETED',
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
            status: (data.status as any) || 'COMPLETED',
            createdAt: data.created_at ? new Date(data.created_at) : new Date(),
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
    // Only emit to room — socket already joined the room on register (no duplicate)
    this.server.to(deviceId).emit(event, payload);
    this.logger.log(`Emitted [${event}] to Kiosk: ${deviceId}`);
    return true;
  }

  // ─── Send Print Job to Kiosk ──────────────────────────────────────────────
  // Payment complete hole Order Service ei method call korbe

  @SubscribeMessage('print:ack')
  async handlePrintAck(
    @MessageBody() data: { orderId: string },
    @ConnectedSocket() client: Socket,
  ) {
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
    const payload = { ...orderData, jobId: orderData.orderId, ackRequired: true, attempt: 1 };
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
