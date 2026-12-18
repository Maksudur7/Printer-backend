import { Controller, Get, Post, Body, Patch, Param, UseGuards } from '@nestjs/common';
import { KioskService } from './kiosk.service';
import { CreateKioskDto } from './dto/create-kiosk.dto';
import { UpdateKioskStatusDto } from './dto/update-kiosk.dto';
import { KioskStatus } from '@prisma/client';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';
import { KioskAuthGuard, KioskRegistrationGuard } from '../../shared/guards/kiosk-auth.guard';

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

  @Get('all')
  findAll() {
    return this.kioskService.findAll();
  }

  @Get(':deviceId')
  findOne(@Param('deviceId') deviceId: string) {
    return this.kioskService.findOne(deviceId);
  }

  @UseGuards(KioskAuthGuard)
  @Patch(':deviceId/heartbeat')
  heartbeat(@Param('deviceId') deviceId: string) {
    return this.kioskService.updateHeartbeat(deviceId);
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