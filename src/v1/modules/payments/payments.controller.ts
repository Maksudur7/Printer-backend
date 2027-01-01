import { Controller, Get, Post, Body, Param, Res, Query, NotFoundException, UseGuards, UseInterceptors, Req, BadRequestException } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';
import { GatewayUnreachable } from './gateway-client';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';
import { KioskAuthGuard, KioskOrAdminGuard } from '../../shared/guards/kiosk-auth.guard';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { IdempotencyInterceptor } from '../../common/idempotency.interceptor';
import { OrderAccessGuard } from '../../shared/guards/order-access';

@Controller('v1/payments')
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly refundsService: RefundsService,
  ) { }

  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseInterceptors(IdempotencyInterceptor)
  @UseGuards(OrderAccessGuard)
  @Post('initiate')
  async initiatePayment(@Body() body: { orderId: string; method?: string; clientRequestId?: string }) {
    if (!body?.orderId) {
      throw new NotFoundException('Order ID is required');
    }
    return this.paymentsService.initPayment(body.orderId, body.method);
  }

  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseInterceptors(IdempotencyInterceptor)
  @UseGuards(OrderAccessGuard)
  @Post('init/:orderId')
  async initPayment(@Param('orderId') orderId: string, @Body() body?: { method?: string; clientRequestId?: string }) {
    return this.paymentsService.initPayment(orderId, body?.method);
  }

  // Cash payment INTENT only: never marks paid/queued, never dispatches.
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseInterceptors(IdempotencyInterceptor)
  @UseGuards(OrderAccessGuard)
  @Post('cash-intent')
  async cashIntent(@Body() body: { orderId: string; clientRequestId?: string }) {
    if (!body?.orderId) throw new BadRequestException('Order ID is required');
    return this.paymentsService.recordCashIntent(body.orderId);
  }

  // Only the shop counter confirms cash, from the shop PC with its own
  // secret: the money is in the shopkeeper's hand, not the admin's.
  @UseGuards(KioskAuthGuard)
  @Post('cash-confirm')
  async cashConfirm(@Body() body: { orderId: string; operatorConfirmed?: boolean }, @Req() req: any) {
    if (!body?.orderId) throw new BadRequestException('Order ID is required');
    if (body.operatorConfirmed !== true) {
      throw new BadRequestException('operatorConfirmed=true is required');
    }
    return this.paymentsService.confirmCashPayment(body.orderId, req.kiosk?.deviceId);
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
  sslcommerzSuccess(@Body() body: any, @Res() res: any) {
    return this.finishAtBrowser('SSLCOMMERZ', body, body?.value_a, res);
  }

  // Tell the customer only; an IPN or the recheck still settles real money.
  @Post('sslcommerz/fail')
  sslcommerzFail(@Body() body: any, @Res() res: any) {
    return res.redirect(303, this.checkoutUrl(body?.value_a, 'failed'));
  }

  @Post('sslcommerz/cancel')
  sslcommerzCancel(@Body() body: any, @Res() res: any) {
    return res.redirect(303, this.checkoutUrl(body?.value_a, 'cancelled'));
  }

  @Get('bkash/callback')
  async bkashCallback(@Query() query: any, @Res() res: any) {
    if (query.status !== 'success') {
      return res.redirect(303, this.checkoutUrl(query.orderId,
        query.status === 'cancel' ? 'cancelled' : 'failed'));
    }
    return this.finishAtBrowser('BKASH', query, query.orderId, res);
  }

  private get site() {
    return (process.env.FRONTEND_URL || 'http://localhost:3000')
      .split(',')[0].trim().replace(/\/$/, '');
  }

  private checkoutUrl(orderId: unknown, status: string) {
    const id = typeof orderId === 'string' ? orderId : '';
    return id
      ? `${this.site}/checkout?orderId=${encodeURIComponent(id)}&status=${status}`
      : `${this.site}/payment/fail`;
  }

  /** The customer is looking at this request, so it always ends on a page
   *  that says what to do next, never on an error text. */
  private async finishAtBrowser(
    method: 'SSLCOMMERZ' | 'BKASH', body: any, orderId: unknown, res: any,
  ) {
    try {
      const result: any = await this.paymentsService.completeGatewayPayment(method, body);
      return res.redirect(303,
        `${this.site}/payment/success?orderId=${encodeURIComponent(result.orderId)}`);
    } catch (err: any) {
      // No answer from the payment company: the money may have been taken.
      // That page keeps checking, and recheckOpenPayments settles it.
      if (err instanceof GatewayUnreachable && typeof orderId === 'string' && orderId) {
        return res.redirect(303,
          `${this.site}/payment/success?orderId=${encodeURIComponent(orderId)}`);
      }
      return res.redirect(303, this.checkoutUrl(orderId, 'failed'));
    }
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

  /**
   * Operator cash queue for the admin/kiosk UI.
   * GET /v1/payments/cash-pending
   * Auth: admin JWT (all kiosks, optional ?kioskId= filter) OR kiosk
   * secret headers x-kiosk-secret + x-device-id (forced to that kiosk).
   * Query: kioskId, limit (1-100, default 50),
   *        includeUnmarked=true (also unpaid orders without a cash
   *        intent marker), maxAgeDays (default originals retention).
   * 200: { success, count, orders: [{ orderId, orderNumber, token,
   *        serviceType, kioskId, totalAmount, paidAmount, amountDue,
   *        currency:'BDT', paymentStatus, printStatus, cashIntent,
   *        cashIntentAt, fileName, copyCount, paperSize,
   *        customerName, phoneLast4, createdAt, ageSeconds }] }
   * Oldest first. Confirm with POST /v1/payments/cash-confirm
   * { orderId, operatorConfirmed: true } (idempotent).
   */
  @UseGuards(KioskOrAdminGuard)
  @Get('cash-pending')
  async cashPending(
    @Req() req: any,
    @Query('kioskId') kioskId?: string,
    @Query('limit') limit?: string,
    @Query('includeUnmarked') includeUnmarked?: string,
    @Query('maxAgeDays') maxAgeDays?: string,
  ) {
    return this.paymentsService.listCashPending({
      kioskScope: req.kiosk?.deviceId,
      fullPhone: !req.kiosk,
      kioskId,
      limit: limit ? parseInt(limit, 10) : undefined,
      includeUnmarked: includeUnmarked === 'true',
      maxAgeDays: maxAgeDays ? parseInt(maxAgeDays, 10) : undefined,
    });
  }


  // ── Admin refunds ────────────────────────────────────────────────
  // POST /v1/payments/refunds { orderId | orderNumber, amount?, reason?, onlineOnly? }
  //   -> REQUESTED (409 if an active refund exists for the order)
  // POST /v1/payments/refunds/:id/approve
  //   -> gateway refund when configured+verified, otherwise MANUAL
  //      with an explanatory note (never fake COMPLETED)
  // POST /v1/payments/refunds/:id/manual-confirm { confirmed:true, note?, reference? }
  //   -> COMPLETED + order REFUNDED (only after money returned)
  // POST /v1/payments/refunds/:id/fail { note? } -> FAILED
  // GET  /v1/payments/refunds[?status=MANUAL] / GET .../refunds/:id
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post('refunds')
  async createRefund(
    @Body() body: Parameters<RefundsService['create']>[0],
    @Req() req: any,
  ) {
    return this.refundsService.create(body, req.user?.id || req.user?.email);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('refunds')
  async listRefunds(@Query('status') status?: string) {
    return this.refundsService.list(status);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('refunds/:id')
  async getRefund(@Param('id') id: string) {
    return this.refundsService.get(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post('refunds/:id/approve')
  async approveRefund(@Param('id') id: string, @Req() req: any) {
    return this.refundsService.approve(id, req.user?.id || req.user?.email);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post('refunds/:id/manual-confirm')
  async manualConfirmRefund(
    @Param('id') id: string,
    @Body() body: { confirmed?: boolean; note?: string; reference?: string },
    @Req() req: any,
  ) {
    return this.refundsService.manualConfirm(
      id,
      body || {},
      req.user?.id || req.user?.email,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post('refunds/:id/fail')
  async failRefund(@Param('id') id: string, @Body() body?: { note?: string }) {
    return this.refundsService.fail(id, body?.note);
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
