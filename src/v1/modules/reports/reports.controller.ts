import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ReportsService } from './reports.service';
import { ShopAccountsService } from './shop-accounts.service';
import { KioskOrAdminGuard } from '../../shared/guards/kiosk-auth.guard';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';
import { OrderAccessGuard } from '../../shared/guards/order-access';

/** Admin JWT (any/all kiosks) or kiosk secret (own kiosk only). */
@Controller('v1/reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly accounts: ShopAccountsService,
  ) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('insights')
  insights(@Query('days') days?: string) {
    return this.accounts.insights(days);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('shop-accounts')
  shopAccounts() {
    return this.accounts.all();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('settlements')
  settlements(@Query('kioskId') kioskId?: string) {
    return this.accounts.settlements(kioskId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post('settlements')
  recordSettlement(@Req() req: any, @Body() body: any) {
    return this.accounts.record(body, req.user?.email);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('month')
  month(@Query('month') month?: string, @Query('kioskId') kioskId?: string) {
    return this.accounts.month(month, kioskId);
  }

  @UseGuards(KioskOrAdminGuard)
  @Get('day-end')
  dayEnd(
    @Req() req: any,
    @Query('date') date?: string,
    @Query('kioskId') kioskId?: string,
  ) {
    return this.reports.dayEnd(req, date, kioskId);
  }

  // Admin monitoring: per-shop status/version/orders/revenue today +
  // per-feature usage counts. Admin JWT only (not kiosk secret).
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('shop-usage')
  shopUsage() {
    return this.reports.shopUsage();
  }
}

@Controller('v1/jobs')
export class JobsController {
  constructor(private readonly reports: ReportsService) {}

  // Shop-desk history: ?token=&phone=&fileName=&status=&date=YYYY-MM-DD&from=&to=
  // &kioskId=&serviceType=&page=&limit=
  @UseGuards(KioskOrAdminGuard)
  @Get('history')
  history(@Req() req: any, @Query() query: Record<string, string>) {
    return this.reports.jobHistory(req, query);
  }

  // Customer queue estimate by order id (uuid, same exposure as
  // GET /v1/order/:id): { position, jobsAhead, estMinutes, ... }
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @UseGuards(OrderAccessGuard)
  @Get('queue/:orderId')
  queue(@Param('orderId') orderId: string) {
    return this.reports.queueEstimate(orderId);
  }
}
