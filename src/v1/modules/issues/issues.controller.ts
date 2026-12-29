import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { KioskOrAdminGuard } from '../../shared/guards/kiosk-auth.guard';
import { OrderAccessGuard } from '../../shared/guards/order-access';
import { IssuesService } from './issues.service';

@Controller('v1/issues')
export class IssuesController {
  constructor(private readonly issues: IssuesService) {}

  @UseGuards(OrderAccessGuard)
  @Get('order/:orderId')
  forOrder(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.issues.forOrder(orderId);
  }

  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @UseGuards(OrderAccessGuard)
  @Post('order/:orderId')
  report(@Param('orderId', ParseUUIDPipe) orderId: string, @Body() body: any) {
    return this.issues.report(orderId, body);
  }

  @UseGuards(KioskOrAdminGuard)
  @Get()
  list(@Req() req: any, @Query('status') status?: string) {
    return this.issues.list(req, status);
  }

  @UseGuards(KioskOrAdminGuard)
  @Post(':id/resolve')
  resolve(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() body: any) {
    return this.issues.resolve(req, id, body?.resolution);
  }
}
