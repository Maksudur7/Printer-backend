import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { CreateKioskDto } from './dto/create-kiosk.dto';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { UpdateKioskStatusDto } from './dto/update-kiosk.dto';
import * as QRCode from 'qrcode';
import { KioskStatus } from '@prisma/client';
import * as crypto from 'crypto';

/** Strip secrets before any kiosk object leaves the server. */
export function publicKiosk<T extends Record<string, any>>(kiosk: T): Omit<T, 'apiSecret' | 'wifiPassword'> {
  if (!kiosk) return kiosk;
  const { apiSecret, wifiPassword, ...rest } = kiosk as any;
  return rest;
}

@Injectable()
export class KioskService {
  constructor(private prisma: PrismaService) { }

  async create(createKioskDto: CreateKioskDto) {
    const { name, deviceId, location } = createKioskDto;
    const commissionRate = (createKioskDto as any).commissionRate !== undefined
      ? KioskService.parseCommissionRate((createKioskDto as any).commissionRate)
      : undefined;

    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim().replace(/\/$/, '');
    const targetUrl = `${frontendUrl}/upload?deviceId=${encodeURIComponent(deviceId)}`;

    const qrCodeImage = await QRCode.toDataURL(targetUrl);

    const existing = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (existing) {
      throw new BadRequestException(`Kiosk ${deviceId} is already registered`);
    }
    const apiSecret = crypto.randomBytes(32).toString('hex');
    const kiosk = await this.prisma.kiosk.create({
      data: { name, deviceId, location, qrCodeUrl: qrCodeImage, status: 'ONLINE', apiSecret, ...(commissionRate !== undefined ? { commissionRate } : {}) } as any,
    });
    // apiSecret returned exactly once, at provisioning time.
    return { ...publicKiosk(kiosk), apiSecret };
  }

  // ২. Heartbeat Update
  async updateHeartbeat(deviceId: string) {
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new NotFoundException('Kiosk not found');

    // If device was forced OFFLINE by admin, don't auto-online it
    if (kiosk.status === 'MAINTENANCE' || kiosk.status === 'OFFLINE') {
        return publicKiosk(kiosk);
    }

    const updated = await this.prisma.kiosk.update({
      where: { deviceId },
      data: {
        lastHeartbeat: new Date(),
        status: 'ONLINE',
      },
    });
    return publicKiosk(updated);
  }

  // Network configuration update (Wi-Fi, IP, Port)
  async updateNetwork(deviceId: string, networkDto: any) {
    const str = (v: any, max: number) =>
      v === undefined || v === null ? undefined : String(v).slice(0, max);
    const port = Math.floor(Number(networkDto?.localPort));
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new NotFoundException('Kiosk not found');
    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: {
        connectionType: ['WIFI', 'ETHERNET'].includes(
          String(networkDto?.connectionType || 'WIFI').toUpperCase())
          ? String(networkDto.connectionType).toUpperCase() : 'WIFI',
        wifiSsid: str(networkDto?.wifiSsid, 64),
        wifiPassword: str(networkDto?.wifiPassword, 128),
        wifiSecurity: ['WPA', 'WEP', 'NONE'].includes(
          String(networkDto?.wifiSecurity || 'WPA').toUpperCase())
          ? String(networkDto.wifiSecurity).toUpperCase() : 'WPA',
        localIp: str(networkDto?.localIp, 45),
        localPort: Number.isFinite(port) && port >= 1 && port <= 65535 ? port : 8765,
      },
    }));
  }

  // ৩. Paper ba Ink level update (Hardware/System theke ashbe)
  async updateStatus(deviceId: string, updateDto: UpdateKioskStatusDto) {
    const STATUSES = ['ONLINE', 'OFFLINE', 'MAINTENANCE', 'OUT_OF_PAPER', 'OUT_OF_INK', 'SYSTEM_ERROR'];
    if (updateDto.status !== undefined && !STATUSES.includes(updateDto.status)) {
      throw new BadRequestException(`Invalid kiosk status: ${updateDto.status}`);
    }
    let finalStatus: KioskStatus = updateDto.status as KioskStatus || 'ONLINE';

    // --- AUTO-OFF LOGIC ---
    if (updateDto.paperLevel !== undefined && updateDto.paperLevel < 5) {
        finalStatus = 'OUT_OF_PAPER';
    } else if (updateDto.inkLevel !== undefined && updateDto.inkLevel < 5) {
        finalStatus = 'OUT_OF_INK';
    }

    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: {
        status: finalStatus,
        paperLevel: updateDto.paperLevel,
        inkLevel: updateDto.inkLevel,
        lastError: updateDto.status === 'SYSTEM_ERROR' ? 'Hardware Failure' : null
      },
    }));
  }

  // Admin manually toggles status
  async adminToggleStatus(deviceId: string, status: KioskStatus) {
    const STATUSES = ['ONLINE', 'OFFLINE', 'MAINTENANCE', 'OUT_OF_PAPER', 'OUT_OF_INK', 'SYSTEM_ERROR'];
    if (!STATUSES.includes(status)) {
      throw new BadRequestException(`Invalid kiosk status: ${status}`);
    }
    return publicKiosk(await this.prisma.kiosk.update({
        where: { deviceId },
        data: { status }
    }));
  }

  // Admin Dashboard Statistics
  async getDashboardStats() {
    const kiosks = await this.prisma.kiosk.findMany();
    const online = kiosks.filter(k => k.status === 'ONLINE').length;
    const errors = kiosks.filter(k => ['OUT_OF_PAPER', 'OUT_OF_INK', 'SYSTEM_ERROR'].includes(k.status)).length;
    const totalRev = kiosks.reduce((acc, k) => acc + (k.totalRevenue || 0), 0);

    return {
        totalDevices: kiosks.length,
        onlineCount: online,
        errorCount: errors,
        totalRevenue: totalRev,
        devices: kiosks.map(publicKiosk)
    };
  }

  async findAll() {
    const kiosks = await this.prisma.kiosk.findMany({ orderBy: { createdAt: 'desc' } });
    return kiosks.map(publicKiosk);
  }

  async findOne(deviceId: string) {
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new NotFoundException('Kiosk not found');
    return publicKiosk(kiosk);
  }

  // ৪. কিওস্ক ডিলিট করা (Cascade with atomic $transaction)
  async remove(deviceId: string) {
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new NotFoundException('Kiosk not found');

    return this.prisma.$transaction(async (tx) => {
      // Step 1: এই kiosk-এর সব Orders খোঁজো
      const orders = await tx.order.findMany({
        where: { kioskId: deviceId },
        select: { id: true },
      });
      const orderIds = orders.map((o) => o.id);

      // Step 2: সেই Orders-এর সব Payments ডিলিট করো
      if (orderIds.length > 0) {
        await tx.payment.deleteMany({
          where: { orderId: { in: orderIds } },
        });
      }

      // Step 3: সব Orders ডিলিট করো
      await tx.order.deleteMany({ where: { kioskId: deviceId } });

      // Step 4: সব Printers ডিলিট করো (relation: kiosk.id দিয়ে)
      await tx.printer.deleteMany({ where: { kioskId: kiosk.id } });

      // Step 5: এখন Kiosk ডিলিট করো
      await tx.kiosk.delete({ where: { deviceId } });

      return { message: 'Kiosk and all related data deleted successfully' };
    });
  }

  // ৫. কিওস্ক ইনফো আপডেট করা
  /** Validate a commission percent (0-100, decimals allowed). */
  static parseCommissionRate(v: unknown): number {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      throw new BadRequestException(
        'commissionRate must be a number between 0 and 100 (percent)');
    }
    return Math.round(n * 100) / 100;
  }

  /** Admin: set this shop's platform commission percent. */
  async setCommissionRate(deviceId: string, commissionRate: unknown) {
    const rate = KioskService.parseCommissionRate(commissionRate);
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new NotFoundException('Kiosk not found');
    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: { commissionRate: rate } as any,
    }));
  }

  async updateInfo(deviceId: string, data: { name?: string; location?: string; commissionRate?: number }) {
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new NotFoundException('Kiosk not found');
    // Whitelist: body is untyped, so apiSecret/status/totalRevenue/
    // wifiPassword must never be mass-assignable through this route.
    const safe: { name?: string; location?: string; commissionRate?: number } = {};
    if ((data as any)?.commissionRate !== undefined) {
      safe.commissionRate =
        KioskService.parseCommissionRate((data as any).commissionRate);
    }
    if (typeof data?.name === 'string' && data.name.trim()) {
      safe.name = data.name.trim().slice(0, 200);
    }
    if (typeof data?.location === 'string') {
      safe.location = data.location.slice(0, 200);
    }
    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: safe as any,
    }));
  }

  /** Admin: provision/rotate a kiosk secret. Returned once. */
  async rotateSecret(deviceId: string) {
    const apiSecret = crypto.randomBytes(32).toString('hex');
    const kiosk = await this.prisma.kiosk.update({ where: { deviceId }, data: { apiSecret } });
    return { ...publicKiosk(kiosk), apiSecret };
  }
};