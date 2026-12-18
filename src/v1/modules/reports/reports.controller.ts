import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ReportsService } from './reports.service';
import { KioskOrAdminGuard } from '../../shared/guards/kiosk-auth.guard';

/** Admin JWT (any/all kiosks) or kiosk secret (own kiosk only). */
@Controller('v1/reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @UseGuards(KioskOrAdminGuard)
  @Get('day-end')
  dayEnd(
    @Req() req: any,
    @Query('date') date?: string,
    @Query('kioskId') kioskId?: string,
  ) {
    return this.reports.dayEnd(req, date, kioskId);
  }
}

@Controller('v1/jobs')
export class JobsController {
  constructor(private readonly reports: ReportsService) {}

  // Shop-desk history: ?token=&phone=&date=YYYY-MM-DD&from=&to=
  // &kioskId=&serviceType=&page=&limit=
  @UseGuards(KioskOrAdminGuard)
  @Get('history')
  history(@Req() req: any, @Query() query: Record<string, string>) {
    return this.reports.jobHistory(req, query);
  }

  // Customer queue estimate by order id (uuid, same exposure as
  // GET /v1/order/:id): { position, jobsAhead, estMinutes, ... }
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Get('queue/:orderId')
  queue(@Param('orderId') orderId: string) {
    return this.reports.queueEstimate(orderId);
  }
}
