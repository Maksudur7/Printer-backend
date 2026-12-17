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

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const targetUrl = `${frontendUrl}/upload?deviceId=${deviceId}`;

    const qrCodeImage = await QRCode.toDataURL(targetUrl);

    const apiSecret = crypto.randomBytes(32).toString('hex');
    const kiosk = await this.prisma.kiosk.create({
      data: { name, deviceId, location, qrCodeUrl: qrCodeImage, status: 'ONLINE', apiSecret },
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
    const { connectionType, wifiSsid, wifiPassword, wifiSecurity, localIp, localPort } = networkDto;
    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: {
        connectionType: connectionType || 'WIFI',
        wifiSsid,
        wifiPassword,
        wifiSecurity: wifiSecurity || 'WPA',
        localIp,
        localPort: localPort ? Number(localPort) : 8765,
      },
    }));
  }

  // ৩. Paper ba Ink level update (Hardware/System theke ashbe)
  async updateStatus(deviceId: string, updateDto: UpdateKioskStatusDto) {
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
  async updateInfo(deviceId: string, data: { name?: string; location?: string }) {
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new NotFoundException('Kiosk not found');

    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data,
    }));
  }

  /** Admin: provision/rotate a kiosk secret. Returned once. */
  async rotateSecret(deviceId: string) {
    const apiSecret = crypto.randomBytes(32).toString('hex');
    const kiosk = await this.prisma.kiosk.update({ where: { deviceId }, data: { apiSecret } });
    return { ...publicKiosk(kiosk), apiSecret };
  }
};