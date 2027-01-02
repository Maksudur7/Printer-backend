import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { CreateKioskDto } from './dto/create-kiosk.dto';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { UpdateKioskStatusDto } from './dto/update-kiosk.dto';
import * as QRCode from 'qrcode';
import { KioskStatus } from '@prisma/client';
import * as crypto from 'crypto';
import { money } from '../../common/money';
import { endShopSessions } from '../../common/shop-sessions';
import { normalizeBdPhoneNumber } from '../../common/utils/phone.util';
import {
  liveStatus,
  parsePaymentMethods,
  parsePriceOverrides,
  parseShopLocks,
  sanitizeSoftwareVersion,
  lockedFeaturesFromBody,
  validatePaymentMethods,
  validatePriceOverrides,
  validatePrinterRole,
  NEW_SHOP_COMMISSION,
} from '../config/shop-config';
import { printerRolesMap, syncPrinters } from './printer-sync';

/**
 * Strip secrets before any kiosk object leaves the server. Shop
 * price overrides / payment methods are public (customers see the
 * prices anyway) and are normalized here: priceOverrides null when
 * the shop uses global prices, paymentMethods always the effective
 * enabled list (all four when unrestricted).
 */
export function publicKiosk<T extends Record<string, any>>(kiosk: T): Omit<T, 'apiSecret' | 'wifiPassword'> {
  if (!kiosk) return kiosk;
  const { apiSecret, wifiPassword, ...rest } = kiosk as any;
  const overrides = parsePriceOverrides(rest.priceOverrides);
  const locks = parseShopLocks(rest);
  return {
    ...rest,
    status: liveStatus(rest),
    priceOverrides: Object.keys(overrides).length ? overrides : null,
    paymentMethods: parsePaymentMethods(rest.paymentMethods),
    softwareVersion: rest.softwareVersion ?? null,
    shopLocked: locks.shopLocked,
    lockedFeatures: locks.lockedFeatures,
    featureLocks: locks.featureLocks,
    priceEditLocked: locks.priceEditLocked,
    paymentEditLocked: locks.paymentEditLocked,
    locks,
  };
}

/** What anyone may see about a shop: who, where, open, and what it sells. */
const SHOP_PUBLIC_FIELDS = ['id', 'deviceId', 'name', 'location', 'status',
  'shopLocked', 'lockedFeatures', 'featureLocks', 'paymentMethods',
  'priceOverrides'];

export function publicShopView(kiosk: Record<string, any>): Record<string, any> {
  const view: Record<string, any> = publicKiosk(kiosk);
  return Object.fromEntries(
    SHOP_PUBLIC_FIELDS.filter((f) => f in view).map((f) => [f, view[f]]));
}

/** Normalized printer row for admin views (agent state + routing). */
export function publicPrinter(printer: any) {
  if (!printer) return printer;
  return {
    ...printer,
    // Frontend role enum is uppercase (AUTO|GENERAL|PHOTO|...).
    role: printer.role ? String(printer.role).toUpperCase() : null,
    isDefault: printer.isDefault === true,
    agentDefault: printer.agentDefault === true,
    status: printer.status ?? null,
    paperSizes: Array.isArray(printer.paperSizes) ? printer.paperSizes : null,
    queueCount:
      typeof printer.queueCount === 'number' ? printer.queueCount : null,
    capabilities: printer.capabilities ?? null,
    lastSeenAt: printer.lastSeenAt ?? null,
  };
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
    // The shop's home page, so a locked service never greets the customer.
    const targetUrl = `${frontendUrl}/?kiosk=${encodeURIComponent(deviceId)}`;

    const qrCodeImage = await QRCode.toDataURL(targetUrl);

    const existing: any = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (existing && !existing.deletedAt) {
      throw new BadRequestException(`Kiosk ${deviceId} is already registered`);
    }
    const apiSecret = crypto.randomBytes(32).toString('hex');
    const softwareVersion = sanitizeSoftwareVersion(
      (createKioskDto as any).softwareVersion,
    );
    const contactPhone = createKioskDto.contactPhone?.trim()
      ? normalizeBdPhoneNumber(createKioskDto.contactPhone) : undefined;
    const data: any = { name, deviceId, location, ...(contactPhone ? { contactPhone } : {}), qrCodeUrl: qrCodeImage, status: 'OFFLINE', apiSecret, ...(commissionRate !== undefined ? { commissionRate } : {}), ...(softwareVersion ? { softwareVersion } : {}) };
    // A removed shop comes back with its history and settings.
    const kiosk = existing
      ? await this.prisma.kiosk.update({ where: { deviceId },
          data: { ...data, deletedAt: null, lastHeartbeat: null, paperLevel: null, inkLevel: null } })
      : await this.prisma.kiosk.create({ data: { commissionRate: NEW_SHOP_COMMISSION, ...data } });
    // apiSecret returned exactly once, at provisioning time.
    return { ...publicKiosk(kiosk), ...KioskService.pcSetup(apiSecret) };
  }

  /** What the shop PC's first setup asks for. */
  private static pcSetup(apiSecret: string) {
    return {
      apiSecret,
      serverUrl: (process.env.BACKEND_URL || process.env.APP_URL || '').trim().replace(/\/$/, '') || null,
      websiteUrl: (process.env.FRONTEND_URL || '').trim().replace(/\/$/, '') || null,
    };
  }

  // ২. Heartbeat Update. Agent may report { softwareVersion,
  // printers[] } in the body; version is stored for admin monitoring
  // and printers are synced (same payload as socket kiosk:register).
  async updateHeartbeat(deviceId: string, body?: any) {
    const kiosk = await this.kioskOr404(deviceId);
    const softwareVersion = sanitizeSoftwareVersion(body?.softwareVersion);
    if (Array.isArray(body?.printers)) {
      await syncPrinters(this.prisma, kiosk.id, body.printers).catch(
        () => null,
      );
    }

    // If device was forced OFFLINE by admin, don't auto-online it
    // (the reported version is still recorded).
    // A shop that has never connected is only off because it is new.
    const firstContact = kiosk.lastHeartbeat === null;
    if (!firstContact && (kiosk.status === 'MAINTENANCE' || kiosk.status === 'OFFLINE')) {
        if (softwareVersion && softwareVersion !== (kiosk as any).softwareVersion) {
          return publicKiosk(await this.prisma.kiosk.update({
            where: { deviceId },
            data: { softwareVersion } as any,
          }));
        }
        return publicKiosk(kiosk);
    }

    const updated = await this.prisma.kiosk.update({
      where: { deviceId },
      data: {
        lastHeartbeat: new Date(),
        status: 'ONLINE',
        ...(softwareVersion ? { softwareVersion } : {}),
      } as any,
    });
    return publicKiosk(updated);
  }

  // Network configuration update (Wi-Fi, IP, Port)
  async updateNetwork(deviceId: string, networkDto: any) {
    const str = (v: any, max: number) =>
      v === undefined || v === null ? undefined : String(v).slice(0, max);
    const port = Math.floor(Number(networkDto?.localPort));
    await this.kioskOr404(deviceId);
    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: {
        connectionType: ['WIFI', 'ETHERNET'].includes(
          String(networkDto?.connectionType || 'WIFI').toUpperCase())
          ? String(networkDto.connectionType).toUpperCase() : 'WIFI',
        wifiSsid: str(networkDto?.wifiSsid, 64),
        // The shop's Wi-Fi password stays on the shop PC (agent config).
        // The server never needs it, so never store it — and clear any
        // value saved by older versions.
        wifiPassword: null,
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

    await this.kioskOr404(deviceId);
    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: {
        lastHeartbeat: new Date(),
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
    await this.kioskOr404(deviceId);
    return publicKiosk(await this.prisma.kiosk.update({
        where: { deviceId },
        data: { status }
    }));
  }

  // Admin Dashboard Statistics
  async getDashboardStats() {
    const all: any[] = await this.prisma.kiosk.findMany();
    const kiosks = all.filter(k => !k.deletedAt).map(publicKiosk);
    const online = kiosks.filter(k => k.status === 'ONLINE').length;
    const errors = kiosks.filter(k => ['OUT_OF_PAPER', 'OUT_OF_INK', 'SYSTEM_ERROR'].includes(k.status)).length;
    // What customers paid and kept paid; a removed shop's orders count too.
    const paid = await this.prisma.order.aggregate({
      where: { paymentStatus: 'COMPLETED' }, _sum: { paidAmount: true },
    });

    return {
        totalDevices: kiosks.length,
        onlineCount: online,
        errorCount: errors,
        totalRevenue: money(paid._sum.paidAmount ?? 0),
        devices: kiosks
    };
  }

  /** `full` is for signed-in staff: admins, or the shop's own PC. */
  private shopView(kiosk: any, full: boolean): Record<string, any> {
    return full ? KioskService.stripNetwork(publicKiosk(kiosk)) : publicShopView(kiosk);
  }

  async findAll(full = false) {
    const kiosks: any[] = await this.prisma.kiosk.findMany({ orderBy: { createdAt: 'desc' } });
    return kiosks.filter((k) => !k.deletedAt).map((k) => this.shopView(k, full));
  }

  /** Public kiosk views must not leak shop network/revenue details. */
  static stripNetwork<T extends Record<string, any>>(kiosk: T): T {
    const { wifiSsid, wifiSecurity, localIp, localPort, totalRevenue, ...rest } =
      kiosk as any;
    return rest;
  }

  async findOne(deviceId: string, full = false) {
    // Customers land here from the shop's QR code.
    const kiosk: any = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new NotFoundException('Kiosk not found');
    if (kiosk.deletedAt) throw new NotFoundException('This shop has been closed.');
    return this.shopView(kiosk, full);
  }

  /**
   * ৪. Remove a shop: deactivate, never erase. Orders and payments stay;
   * the shop disappears from lists, cannot sell and its PC loses access.
   */
  async remove(deviceId: string) {
    await this.kioskOr404(deviceId);
    const unprintedPaidOrders: number = await this.prisma.order.count({
      where: {
        kioskId: deviceId,
        paymentStatus: 'COMPLETED',
        printStatus: { not: 'COMPLETED' },
      },
    });
    await this.prisma.kiosk.update({
      where: { deviceId },
      data: { deletedAt: new Date(), status: 'OFFLINE', apiSecret: null } as any,
    });
    endShopSessions(deviceId);
    return {
      message: 'Shop removed. Its order and payment history is kept.' +
        (unprintedPaidOrders
          ? ` ${unprintedPaidOrders} paid order(s) were not printed yet.`
          : ''),
      unprintedPaidOrders,
    };
  }

  // ৫. কিওস্ক ইনফো আপডেট করা
  /** Validate a commission percent (0-100, decimals allowed). */
  static parseCommissionRate(v: unknown): number {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      throw new BadRequestException(
        'commissionRate must be a number between 0 and 100 (percent)');
    }
    return money(n);
  }

  /** Admin: set this shop's platform commission percent. */
  async setCommissionRate(deviceId: string, commissionRate: unknown) {
    const rate = KioskService.parseCommissionRate(commissionRate);
    await this.kioskOr404(deviceId);
    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: { commissionRate: rate } as any,
    }));
  }

  /**
   * Per-shop price overrides + enabled payment methods.
   * Body: { priceOverrides?, paymentMethods? } — each field optional,
   * null resets that field to global prices / all methods. Unknown
   * keys, non-positive prices and an empty payment-method list are
   * rejected (see config/shop-config validators).
   * Admin (actor.isAdmin) can always edit; the shop itself (kiosk
   * secret) is rejected with 403 PRICE_EDIT_LOCKED /
   * PAYMENT_EDIT_LOCKED when admin locked that edit.
   */
  async updateShopSettings(
    deviceId: string,
    body: any,
    actor: { isAdmin: boolean } = { isAdmin: false },
  ) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('Shop settings body must be an object');
    }
    const data: Record<string, unknown> = {};
    if (body.priceOverrides !== undefined) {
      data.priceOverrides = validatePriceOverrides(body.priceOverrides);
    }
    if (body.paymentMethods !== undefined) {
      data.paymentMethods = validatePaymentMethods(body.paymentMethods);
    }
    if (!Object.keys(data).length) {
      throw new BadRequestException(
        'Nothing to update: send priceOverrides and/or paymentMethods',
      );
    }
    const kiosk = await this.kioskOr404(deviceId);
    if (!actor.isAdmin) {
      const locks = parseShopLocks(kiosk);
      if (data.priceOverrides !== undefined && locks.priceEditLocked) {
        throw new ForbiddenException({
          code: 'PRICE_EDIT_LOCKED',
          message: 'Price editing is locked for this shop by the admin.',
        });
      }
      if (data.paymentMethods !== undefined && locks.paymentEditLocked) {
        throw new ForbiddenException({
          code: 'PAYMENT_EDIT_LOCKED',
          message: 'Payment-method editing is locked for this shop by the admin.',
        });
      }
    }
    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: data as any,
    }));
  }

  /**
   * Admin: set shop locks. Canonical body (each optional):
   * { shopLocked?, featureLocks?: { photo, upload, design, document,
   *     template, reprint }, priceEditLocked?, paymentEditLocked? }
   * lockedFeatures array is also accepted (null/[] clears).
   */
  async updateLocks(deviceId: string, body: any) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('Locks body must be an object');
    }
    const data: Record<string, unknown> = {};
    const bool = (key: string) => {
      if (body[key] === undefined) return;
      if (typeof body[key] !== 'boolean') {
        throw new BadRequestException(`${key} must be true or false`);
      }
      data[key] = body[key];
    };
    bool('shopLocked');
    bool('priceEditLocked');
    bool('paymentEditLocked');
    const lockedFeatures = lockedFeaturesFromBody(body);
    if (lockedFeatures !== undefined) {
      data.lockedFeatures = lockedFeatures;
    }
    if (!Object.keys(data).length) {
      throw new BadRequestException(
        'Nothing to update: send shopLocked, featureLocks, priceEditLocked and/or paymentEditLocked',
      );
    }
    await this.kioskOr404(deviceId);
    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: data as any,
    }));
  }

  private async kioskOr404(deviceId: string) {
    const kiosk: any = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new NotFoundException('Kiosk not found');
    if (kiosk.deletedAt) {
      throw new NotFoundException(
        'This shop has been removed. Register the same machine number again to bring it back.');
    }
    return kiosk;
  }

  /**
   * Agent printer sync (kiosk secret):
   * PATCH /v1/kiosks/:deviceId/printers
   *   { printers: [{ windowsName, displayName, status, isColor,
   *       paperSizes, isDefault, queueCount, driverName, portName,
   *       role, capabilities }], softwareVersion? }
   * Also refreshes lastHeartbeat (+ softwareVersion when sent).
   * Admin routing fields are never overwritten (see printer-sync).
   */
  async syncPrintersFromAgent(deviceId: string, body: any) {
    if (!body || typeof body !== 'object' || !Array.isArray(body.printers)) {
      throw new BadRequestException(
        'Body must be { printers: [...], softwareVersion? }',
      );
    }
    const kiosk = await this.kioskOr404(deviceId);
    const synced = await syncPrinters(this.prisma, kiosk.id, body.printers);
    const softwareVersion = sanitizeSoftwareVersion(body.softwareVersion);
    await this.prisma.kiosk.update({
      where: { deviceId },
      data: {
        lastHeartbeat: new Date(),
        ...(kiosk.lastHeartbeat === null ? { status: 'ONLINE' } : {}),
        ...(softwareVersion ? { softwareVersion } : {}),
      } as any,
    });
    const { printers } = await this.listPrinters(deviceId);
    return {
      deviceId,
      synced,
      softwareVersion: softwareVersion ?? (kiosk as any).softwareVersion ?? null,
      printerRoles: printerRolesMap(printers),
      printers,
    };
  }

  /** Admin: printers the agent synced for this shop + routing state. */
  async listPrinters(deviceId: string) {
    const kiosk = await this.kioskOr404(deviceId);
    const printers = await (this.prisma as any).printer.findMany({
      where: { kioskId: kiosk.id },
      orderBy: [{ isDefault: 'desc' }, { windowsName: 'asc' }],
    });
    return {
      deviceId,
      kioskName: kiosk.name ?? null,
      printers: printers.map(publicPrinter),
    };
  }

  /**
   * Admin: printer routing. Body: { isDefault?, role?, displayName?,
   * isActive? } — role photo|document|bw|color|null, one printer per
   * role per shop and one default per shop (assigning clears the
   * previous holder). printerId accepts the row id or windowsName.
   */
  async updatePrinter(deviceId: string, printerId: string, body: any) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException('Printer update body must be an object');
    }
    const data: Record<string, unknown> = {};
    if (body.isDefault !== undefined) {
      if (typeof body.isDefault !== 'boolean') {
        throw new BadRequestException('isDefault must be true or false');
      }
      data.isDefault = body.isDefault;
    }
    if (body.isActive !== undefined) {
      if (typeof body.isActive !== 'boolean') {
        throw new BadRequestException('isActive must be true or false');
      }
      data.isActive = body.isActive;
    }
    if (body.role !== undefined) data.role = validatePrinterRole(body.role);
    if (body.displayName !== undefined) {
      if (typeof body.displayName !== 'string' || !body.displayName.trim()) {
        throw new BadRequestException('displayName must be a non-empty string');
      }
      data.displayName = body.displayName.trim().slice(0, 200);
    }
    if (!Object.keys(data).length) {
      throw new BadRequestException(
        'Nothing to update: send isDefault, role, displayName and/or isActive',
      );
    }
    const kiosk = await this.kioskOr404(deviceId);
    const db: any = this.prisma as any;
    const printer =
      (await db.printer.findFirst({
        where: { id: printerId, kioskId: kiosk.id },
      }).catch(() => null)) ||
      (await db.printer.findFirst({
        where: { windowsName: printerId, kioskId: kiosk.id },
      }));
    if (!printer) throw new NotFoundException('Printer not found for this kiosk');

    // One default + one printer per role per shop.
    if (data.isDefault === true) {
      await db.printer.updateMany({
        where: { kioskId: kiosk.id, id: { not: printer.id } },
        data: { isDefault: false },
      });
    }
    if (typeof data.role === 'string') {
      await db.printer.updateMany({
        where: { kioskId: kiosk.id, id: { not: printer.id }, role: data.role },
        data: { role: null },
      });
    }
    const updated = await db.printer.update({
      where: { id: printer.id },
      data,
    });
    return publicPrinter(updated);
  }

  /**
   * Admin: recent activity for one shop — latest orders across all
   * service types (photo/design/document/template/upload/reprint)
   * with job token, statuses, amount and time, newest first.
   */
  async shopActivity(deviceId: string, limitRaw?: unknown) {
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new NotFoundException('Kiosk not found');
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(limitRaw)) || 50),
    );
    const orders = await (this.prisma as any).order.findMany({
      where: { kioskId: deviceId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        photoJob: { select: { token: true, status: true } },
        designJob: { select: { token: true, status: true } },
        documentJob: { select: { token: true, status: true, docType: true } },
        templateJob: { select: { token: true, status: true } },
        reprintLog: { select: { token: true, serviceType: true } },
        customer: { select: { name: true, phone: true } },
      },
    });
    return {
      deviceId,
      kioskName: kiosk.name ?? null,
      count: orders.length,
      activity: orders.map((o: any) => {
        const job = o.photoJob || o.designJob || o.documentJob || o.templateJob;
        return {
          orderId: o.id,
          orderNumber: o.orderNumber,
          token: job?.token ?? o.reprintLog?.token ?? null,
          serviceType: o.serviceType,
          docType: o.documentJob?.docType ?? null,
          jobStatus: job?.status ?? null,
          paymentStatus: o.paymentStatus,
          printStatus: o.printStatus,
          totalAmount: o.totalAmount ?? null,
          paidAmount: o.paidAmount ?? 0,
          copyCount: o.copyCount,
          paperSize: o.paperSize,
          isColor: o.isColor,
          customerName: o.customer?.name ?? null,
          phoneLast4: o.customer?.phone
            ? String(o.customer.phone).slice(-4)
            : o.userPhone
              ? String(o.userPhone).slice(-4)
              : null,
          createdAt: o.createdAt,
          updatedAt: o.updatedAt,
        };
      }),
    };
  }

  async updateInfo(deviceId: string, data: { name?: string; location?: string; contactPhone?: string; commissionRate?: number }) {
    await this.kioskOr404(deviceId);
    // Whitelist: body is untyped, so apiSecret/status/totalRevenue/
    // wifiPassword must never be mass-assignable through this route.
    const safe: { name?: string; location?: string; contactPhone?: string | null; commissionRate?: number } = {};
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
    if (typeof data?.contactPhone === 'string') {
      safe.contactPhone = data.contactPhone.trim() ? normalizeBdPhoneNumber(data.contactPhone) : null;
    }
    return publicKiosk(await this.prisma.kiosk.update({
      where: { deviceId },
      data: safe as any,
    }));
  }

  /** Admin: provision/rotate a kiosk secret. Returned once. */
  async rotateSecret(deviceId: string) {
    await this.kioskOr404(deviceId);
    const apiSecret = crypto.randomBytes(32).toString('hex');
    const kiosk = await this.prisma.kiosk.update({ where: { deviceId }, data: { apiSecret } });
    // Whoever is connected with the old secret is out at once.
    endShopSessions(deviceId);
    return { ...publicKiosk(kiosk), ...KioskService.pcSetup(apiSecret) };
  }
};