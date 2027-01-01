import { Controller, Get, Post, Body, Patch, Param, Query, Req, UseGuards, Optional, NotFoundException } from '@nestjs/common';
import { KioskService } from './kiosk.service';
import { ReportsService } from '../reports/reports.service';
import { CreateKioskDto } from './dto/create-kiosk.dto';
import { UpdateKioskStatusDto } from './dto/update-kiosk.dto';
import { KioskStatus } from '@prisma/client';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';
import { KioskAuthGuard, KioskOrAdminGuard, KioskRegistrationGuard, OptionalShopGuard } from '../../shared/guards/kiosk-auth.guard';

@Controller('v1/kiosk')
export class KioskController {
  constructor(private readonly kioskService: KioskService) {}

  @UseGuards(KioskRegistrationGuard)
  @Post('register')
  create(@Body() createKioskDto: CreateKioskDto) {
    return this.kioskService.create(createKioskDto);
  }

  // --- ADMIN ENDPOINTS (SECURED) ---
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('admin/stats')
  getAdminStats() {
    return this.kioskService.getDashboardStats();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch('admin/toggle/:deviceId')
  adminToggle(@Param('deviceId') deviceId: string, @Body('status') status: KioskStatus) {
    return this.kioskService.adminToggleStatus(deviceId, status);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post('admin/delete/:deviceId')
  remove(@Param('deviceId') deviceId: string) {
    return this.kioskService.remove(deviceId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch('admin/update/:deviceId')
  update(@Param('deviceId') deviceId: string, @Body() body: any) {
    return this.kioskService.updateInfo(deviceId, body);
  }
  // -----------------------

  // Admin: per-shop commission percent { commissionRate: 15 }
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch('admin/commission/:deviceId')
  setCommission(@Param('deviceId') deviceId: string, @Body() body: any) {
    return this.kioskService.setCommissionRate(deviceId, body?.commissionRate);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post('admin/rotate-secret/:deviceId')
  rotateSecret(@Param('deviceId') deviceId: string) {
    return this.kioskService.rotateSecret(deviceId);
  }

  // Anyone may look a shop up; only admins (and the shop's own PC,
  // for its own record) see more than the customer-facing fields.
  @UseGuards(OptionalShopGuard)
  @Get('all')
  findAll(@Req() req: any) {
    return this.kioskService.findAll(!!req.user);
  }

  @UseGuards(OptionalShopGuard)
  @Get(':deviceId')
  findOne(@Param('deviceId') deviceId: string, @Req() req: any) {
    return this.kioskService.findOne(
      deviceId, !!req.user || req.kiosk?.deviceId === deviceId);
  }

  @UseGuards(KioskAuthGuard)
  @Patch(':deviceId/heartbeat')
  heartbeat(@Param('deviceId') deviceId: string, @Body() body?: any) {
    return this.kioskService.updateHeartbeat(deviceId, body);
  }

  @UseGuards(KioskAuthGuard)
  @Patch(':deviceId/network')
  updateNetwork(
    @Param('deviceId') deviceId: string,
    @Body() networkDto: any
  ) {
    return this.kioskService.updateNetwork(deviceId, networkDto);
  }

  @UseGuards(KioskAuthGuard)
  @Patch(':deviceId/status')
  updateStatus(
    @Param('deviceId') deviceId: string,
    @Body() updateDto: UpdateKioskStatusDto
  ) {
    return this.kioskService.updateStatus(deviceId, updateDto);
  }
}

/**
 * Per-shop admin control (plural prefix per API contract; the rest
 * of the kiosk API stays on the legacy singular v1/kiosk).
 * shop-settings: admin JWT (always allowed) OR the shop's own kiosk
 * secret (blocked per-field when admin set price/payment edit locks).
 * Everything else here is admin-JWT only.
 */
@Controller('v1/kiosks')
export class KiosksController {
  constructor(
    private readonly kioskService: KioskService,
    @Optional() private readonly reports?: ReportsService,
  ) {}

  // PATCH /v1/kiosks/:deviceId/shop-settings
  //   { priceOverrides: { bwPrice, colorPrice, photo4RPrice,
  //                       designPrices{}, documentPrices{} } | null,
  //     paymentMethods: ["CASH","BKASH","NAGAD","CARD"] subset | null }
  @UseGuards(KioskOrAdminGuard)
  @Patch(':deviceId/shop-settings')
  shopSettings(
    @Param('deviceId') deviceId: string,
    @Body() body: any,
    @Req() req: any,
  ) {
    return this.kioskService.updateShopSettings(deviceId, body, {
      isAdmin: !!req?.user,
    });
  }

  // PATCH /v1/kiosks/:deviceId/locks (admin)
  //   { shopLocked?, featureLocks?: { photo, upload, design,
  //       document, template, reprint }, priceEditLocked?,
  //     paymentEditLocked? }
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch(':deviceId/locks')
  locks(@Param('deviceId') deviceId: string, @Body() body: any) {
    return this.kioskService.updateLocks(deviceId, body);
  }

  // GET /v1/kiosks/:deviceId/printers (admin) — agent-synced printers
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get(':deviceId/printers')
  printers(@Param('deviceId') deviceId: string) {
    return this.kioskService.listPrinters(deviceId);
  }

  // PATCH /v1/kiosks/:deviceId/printers (kiosk secret, agent sync)
  //   { printers: [{ windowsName, displayName, status, isColor,
  //       paperSizes, isDefault, queueCount, driverName, portName,
  //       role, capabilities }], softwareVersion? }
  @UseGuards(KioskAuthGuard)
  @Patch(':deviceId/printers')
  syncPrinters(@Param('deviceId') deviceId: string, @Body() body: any) {
    return this.kioskService.syncPrintersFromAgent(deviceId, body);
  }

  // PATCH /v1/kiosks/:deviceId/printers/:printerId (admin)
  //   { isDefault?, role?: AUTO|GENERAL|PHOTO|UPLOAD|DOCUMENT|
  //       DESIGN|TEMPLATE|BW|COLOR|null,
  //     displayName?, isActive? }  (printerId = row id or windowsName)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch(':deviceId/printers/:printerId')
  updatePrinter(
    @Param('deviceId') deviceId: string,
    @Param('printerId') printerId: string,
    @Body() body: any,
  ) {
    return this.kioskService.updatePrinter(deviceId, printerId, body);
  }

  // GET /v1/kiosks/:deviceId/activity?limit=50 (admin)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get(':deviceId/activity')
  activity(@Param('deviceId') deviceId: string, @Query('limit') limit?: string) {
    return this.kioskService.shopActivity(deviceId, limit);
  }

  // GET /v1/kiosks/:deviceId/detail (admin) — shop + locks + version
  // + lastSeen + printers + usage in one response.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get(':deviceId/detail')
  async detail(@Param('deviceId') deviceId: string) {
    const shop: any = await this.kioskService.findOne(deviceId, true);
    const [printers, usage] = await Promise.all([
      this.kioskService.listPrinters(deviceId),
      this.reports
        ? this.reports.shopUsage(deviceId)
        : Promise.resolve(null),
    ]);
    const usageRow = usage?.shops?.find((s: any) => s.deviceId === deviceId);
    if (!shop) throw new NotFoundException('Kiosk not found');
    const printerRoles: Record<string, string> = {};
    for (const p of printers.printers) {
      if (p.role && p.isActive !== false) {
        printerRoles[p.role] = p.windowsName;
        printerRoles[String(p.role).toLowerCase()] = p.windowsName;
      }
    }
    return {
      shop,
      locks: shop.locks,
      shopLocked: shop.locks.shopLocked,
      lockedFeatures: shop.locks.lockedFeatures,
      featureLocks: shop.locks.featureLocks,
      priceLocked: shop.locks.priceEditLocked,
      paymentLocked: shop.locks.paymentEditLocked,
      softwareVersion: shop.softwareVersion ?? null,
      lastSeen: shop.lastHeartbeat ?? null,
      status: shop.status,
      printers: printers.printers,
      printerRoles,
      usage: usageRow ?? null,
      date: usage?.date ?? null,
      timezone: usage?.timezone ?? 'Asia/Dhaka',
    };
  }
}