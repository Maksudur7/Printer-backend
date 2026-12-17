import { Controller, Get, Post, Body, Param, Res, Query, NotFoundException, UseGuards, Req, BadRequestException } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';
import { KioskOrAdminGuard } from '../../shared/guards/kiosk-auth.guard';
import type { Request } from 'express';

@Controller('v1/payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) { }

  @Post('initiate')
  async initiatePayment(@Body() body: { orderId: string; method?: string }) {
    if (!body?.orderId) {
      throw new NotFoundException('Order ID is required');
    }
    return this.paymentsService.initPayment(body.orderId, body.method);
  }

  @Post('init/:orderId')
  async initPayment(@Param('orderId') orderId: string, @Body() body?: { method?: string }) {
    return this.paymentsService.initPayment(orderId, body?.method);
  }

  // Cash payment INTENT only: never marks paid/queued, never dispatches.
  @Post('cash-intent')
  async cashIntent(@Body() body: { orderId: string }) {
    if (!body?.orderId) throw new BadRequestException('Order ID is required');
    return this.paymentsService.recordCashIntent(body.orderId);
  }

  // Operator (authenticated kiosk or admin) confirms cash was received.
  @UseGuards(KioskOrAdminGuard)
  @Post('cash-confirm')
  async cashConfirm(@Body() body: { orderId: string; operatorConfirmed?: boolean }) {
    if (!body?.orderId) throw new BadRequestException('Order ID is required');
    if (body.operatorConfirmed !== true) {
      throw new BadRequestException('operatorConfirmed=true is required');
    }
    return this.paymentsService.confirmCashPayment(body.orderId);
  }

  @Get('success')
  async paymentSuccess(
    @Query('session_id') session_id: string,
    @Query('orderId') orderId: string,
    @Res() res: any
  ) {
    if (!session_id || !orderId) {
      throw new NotFoundException('Missing payment details');
    }

    const result = await this.paymentsService.paymentSuccess({ session_id, orderId });
    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim().replace(/\/$/, '');

    return res.redirect(`${frontendUrl}/payment/success?orderId=${encodeURIComponent(result.orderId)}`);
  }

  // SSLCommerz IPN + success callback (server-validated in service)
  @Post('sslcommerz/ipn')
  async sslcommerzIpn(@Body() body: any) {
    return this.paymentsService.completeGatewayPayment('SSLCOMMERZ', body);
  }

  @Post('sslcommerz/success')
  async sslcommerzSuccess(@Body() body: any, @Res() res: any) {
    const result: any = await this.paymentsService.completeGatewayPayment('SSLCOMMERZ', body);
    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim();
    return res.redirect(`${frontendUrl}/payment/success?orderId=${encodeURIComponent(result.orderId)}`);
  }

  @Get('bkash/callback')
  async bkashCallback(@Query() query: any, @Res() res: any) {
    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim();
    if (query.status !== 'success') {
      return res.redirect(`${frontendUrl}/checkout?orderId=${encodeURIComponent(query.orderId || '')}&status=failed`);
    }
    const result: any = await this.paymentsService.completeGatewayPayment('BKASH', query);
    return res.redirect(`${frontendUrl}/payment/success?orderId=${encodeURIComponent(result.orderId)}`);
  }

  @Post('nagad/callback')
  async nagadCallback(@Body() body: any) {
    return this.paymentsService.completeGatewayPayment('NAGAD', body);
  }

  // Stripe Webhook with signature verification
  @Post('webhook')
  async stripeWebhook(@Req() req: RawBodyRequest<Request>) {
    const sig = req.headers['stripe-signature'];
    if (!sig) throw new BadRequestException('Missing Stripe signature');
    return this.paymentsService.handleWebhook(req.rawBody!, sig as string);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get()
  findAll(@Query('page') page?: string, @Query('limit') limit?: string) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 50;
    return this.paymentsService.findAll(pageNum, limitNum);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.paymentsService.findOne(id);
  }
}
