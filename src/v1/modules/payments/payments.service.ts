import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import Stripe from 'stripe';
import { PrintGateway } from '../print-gateway/print.gateway';
import { StorageService } from '../../shared/storage/storage.service';
import { designSheets } from '../design-studio/design-pricing';
import { photoPrintFile } from '../photo-studio/photo-print-file';
import { retentionDays } from '../../common/retention';
import { gatewayConfig, notConfigured, amountCoversOrder, sslcommerzInitPayload, bkashCreatePayload, parseGatewayCallback, GatewayMethod, METHOD_UNAVAILABLE_MESSAGE } from './gateways';
import {
  assertPaymentMethodEnabled,
  assertShopNotLocked,
  configUnavailable,
  parseShopLocks,
  selectPrinterForRole,
} from '../config/shop-config';
import { emitAnalyticsEvent, emitFailureEvent } from '../../common/monitoring';
import { fromPaisa, money, subMoney, toPaisa } from '../../common/money';

@Injectable()
export class PaymentsService {
  private stripe: any;
  private readonly logger = new Logger(PaymentsService.name);
  private readonly appUrl = (process.env.APP_URL || 'http://localhost:5000').trim().replace(/\/$/, '');
  private readonly frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').trim().replace(/\/$/, '');

  constructor(
    private readonly prisma: PrismaService,
    private readonly printGateway: PrintGateway,
    @Optional() private readonly storage?: StorageService,
  ) {
    if (process.env.STRIPE_SECRET_KEY) {
      this.stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
        apiVersion: '2025-01-27' as any,
      });
    }
  }

  /** Real downloadable URL for dispatch; studio orders may only have filePath. */
  private async resolveFileUrl(order: any): Promise<string | null> {
    // Photo orders: dispatchPrint already set filePath from the job.
    // Ignore legacy public /uploads URLs stored on old orders: static
    // uploads are not served in prod, so they would 404 for the agent.
    // A signed URL is resolved from filePath below instead.
    if (order.fileUrl && !String(order.fileUrl).includes('/uploads/')) {
      return order.fileUrl;
    }
    let rel = order.filePath as string | null;
    if (!rel && order.serviceType === 'DESIGN_STUDIO') {
      const job = await this.prisma.designJob.findUnique({ where: { orderId: order.id } });
      rel = job?.printFilePath || null;
    }
    if (!rel && order.serviceType === 'DOCUMENT_SERVICE') {
      const job = await this.prisma.documentJob.findUnique({ where: { orderId: order.id } });
      rel = job?.outputFilePath || null;
    }
    if (!rel && order.serviceType === 'TEMPLATE_STUDIO') {
      const job = await (this.prisma as any).templateJob
        ?.findUnique({ where: { orderId: order.id } }).catch(() => null);
      rel = job?.outputFilePath || null;
    }
    if (!rel) return null;
    const clean = String(rel).replace(/\\/g, '/')
      .replace(/^.*\/uploads\//, '').replace(/^\.?\/?uploads\//, '');
    // Signed expiring link; agent downloads within TTL. No public /uploads.
    if (this.storage) return this.storage.getSignedUrl(clean, 6 * 3600, order.kioskId);
    const appUrl = (process.env.BACKEND_URL || process.env.APP_URL || 'http://localhost:5000').replace(/\/$/, '');
    return `${appUrl}/uploads/${clean}`;
  }

  private async dispatchPrint(order: any) {
    // A photo prints only its finished sheet: nothing is sent while it
    // is processing, flagged or failed. The sheet upload (or the
    // operator's approval) dispatches it later.
    if (order.serviceType === 'PHOTO_STUDIO') {
      const job = await this.prisma.photoJob
        .findUnique({ where: { orderId: order.id } })
        .catch(() => null);
      const file = photoPrintFile(job);
      if (!file) return false;
      order = { ...order, filePath: file, fileUrl: null };
    }
    const kiosk: any = await this.prisma.kiosk.findUnique({
      where: { deviceId: order.kioskId },
      include: { printers: { where: { isActive: true } } },
    });
    // Admin printer routing: service role -> admin default -> agent
    // default -> colour/BW capability.
    const printerRole =
      order.serviceType === 'PHOTO_STUDIO'
        ? 'photo'
        : order.serviceType === 'DOCUMENT_SERVICE'
          ? 'document'
          : order.serviceType === 'TEMPLATE_STUDIO'
            ? 'template'
            : order.serviceType === 'DESIGN_STUDIO'
              ? 'design'
              : order.serviceType === 'GENERAL_PRINT'
                ? 'upload'
                : order.isColor
                  ? 'color'
                  : 'bw';
    const selectedPrinter: any = selectPrinterForRole(
      kiosk?.printers,
      printerRole as any,
      order.isColor,
    );
    try {
      await (this.prisma as any).printJob?.create({ data: {
        orderId: order.id, kioskId: order.kioskId, status: 'QUEUED',
        payload: { fileName: order.fileName, copyCount: order.copyCount, paperSize: order.paperSize },
      }});
    } catch { /* PrintJob table pending migration; pending-poll fallback */ }
    const fileUrl = await this.resolveFileUrl(order);
    if (!fileUrl && order.serviceType === 'TEMPLATE_STUDIO') {
      // Template orders render only after payment: dispatch the render
      // now (atomic/idempotent in the gateway); the print itself is
      // dispatched from template_rendered / the output upload.
      return this.printGateway.dispatchTemplateRenderByOrder(order.id);
    }
    if (!fileUrl && ['DESIGN_STUDIO', 'DOCUMENT_SERVICE', 'PHOTO_STUDIO']
        .includes(order.serviceType)) {
      // Render not finished yet; gateway dispatches on *_rendered.
      return false;
    }
    let printCopies = order.copyCount;
    let printPaper = order.paperSize || 'A4';
    if (order.serviceType === 'DESIGN_STUDIO' || order.serviceType === 'REPRINT') {
      // Never query with an undefined printFilePath: Prisma would drop
      // the filter and return an arbitrary design job.
      const job = order.serviceType === 'DESIGN_STUDIO'
        ? await this.prisma.designJob.findFirst({
            where: { orderId: order.id },
          }).catch(() => null)
        : order.filePath
          ? await this.prisma.designJob.findFirst({
              where: { printFilePath: order.filePath },
            }).catch(() => null)
          : null;
      if (job) {
        printCopies = designSheets(job.serviceType, order.copyCount);
        printPaper = job.paperSize || printPaper;
      }
    }
    return this.printGateway.sendPrintJob(order.kioskId, {
      orderId: order.id,
      orderNumber: order.orderNumber,
      fileUrl,
      filePath: order.filePath || null,
      fileName: order.fileName,
      pageCount: order.pageCount,
      copyCount: printCopies,
      isColor: order.isColor,
      isDuplex: order.isDuplex,
      orientation: order.orientation,
      paperSize: printPaper,
      fitMode: order.fitMode || 'fit',
      targetPrinter: selectedPrinter?.windowsName || null,
      totalAmount: money(order.totalAmount),
    });
  }

  /**
   * Per-shop payment switches: a method the shop disabled is rejected
   * with 400 { code: 'PAYMENT_METHOD_DISABLED' } before any gateway
   * session/intent is created. CARD gates STRIPE + SSLCOMMERZ;
   * BKASH/NAGAD/CASH gate themselves. FAIL-CLOSED: if the kiosk row
   * cannot be read (DB error, or the order's shop row is missing)
   * payment init throws 503 CONFIG_UNAVAILABLE (retryable) — a
   * locked shop / disabled method must not become sellable during a
   * transient outage. Gateway callbacks and cash-confirm for money
   * already taken do not pass through here and stay allowed.
   */
  private async assertShopPaymentMethod(order: any, method: string) {
    let kiosk: any;
    try {
      kiosk = await (this.prisma as any).kiosk.findUnique({
        where: { deviceId: order.kioskId },
        select: { paymentMethods: true, shopLocked: true, lockedFeatures: true, deletedAt: true },
      });
    } catch {
      throw configUnavailable();
    }
    if (!kiosk) throw configUnavailable();
    // Admin-locked shop: no new payment init / cash intent either
    // (403 SHOP_LOCKED). Confirming an already-recorded cash intent
    // and gateway callbacks for money already taken stay allowed.
    assertShopNotLocked(parseShopLocks(kiosk));
    assertPaymentMethodEnabled(kiosk.paymentMethods, method);
  }

  async initPayment(orderId: string, method?: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.paymentStatus === 'COMPLETED') {
      throw new BadRequestException('Order is already paid');
    }
    if (order.paymentStatus === 'REFUNDED') {
      throw new BadRequestException('Order was refunded; create a new order');
    }
    if (!(toPaisa(order.totalAmount) > 0)) {
      throw new BadRequestException('Order total must be greater than 0');
    }

    // CARD is the shop-level switch name; the card gateway is Stripe.
    const requestedMethod = (method || 'STRIPE').toUpperCase();
    let selectedMethod =
      requestedMethod === 'CARD' ? 'STRIPE' : requestedMethod;
    // Checkout's card button asks for SSLCommerz; a shop with only Stripe
    // keys takes the card through Stripe.
    if (selectedMethod === 'SSLCOMMERZ' &&
        !gatewayConfig('SSLCOMMERZ').configured &&
        process.env.STRIPE_SECRET_KEY) {
      selectedMethod = 'STRIPE';
    }
    await this.assertShopPaymentMethod(order, selectedMethod);

    if (['SSLCOMMERZ', 'BKASH', 'NAGAD'].includes(selectedMethod)) {
      return this.initGatewayPayment(order, selectedMethod as GatewayMethod);
    }
    if (!process.env.STRIPE_SECRET_KEY || selectedMethod !== 'STRIPE') {
      this.logger.warn(`Payment method ${selectedMethod} is not available`);
      return {
        message: METHOD_UNAVAILABLE_MESSAGE,
        paymentUrl: null, url: null, success: false, paymentStatus: 'PENDING',
      };
    }

    // Stripe checkout session তৈরি করা
    try {
      const session = await this.stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: 'bdt',
              product_data: {
                name: `Printing Service - Order #${order.id.slice(0, 8)}`,
                description: `File: ${order.fileName}, Pages: ${order.pageCount}`,
              },
              unit_amount: toPaisa(order.totalAmount), // Stripe minor units = paisa
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: `${this.appUrl}/v1/payments/success?session_id={CHECKOUT_SESSION_ID}&orderId=${orderId}`,
        cancel_url: `${this.frontendUrl}/checkout?orderId=${orderId}&status=cancelled`,
        metadata: {
          orderId: orderId,
        },
      });

      // পেমেন্ট রেকর্ড তৈরি করা
      // INITIATED: session created, no money yet. Settlement flips
      // this row to SETTLED (see markStripeSettled).
      await this.prisma.payment.create({
        data: {
          orderId: order.id,
          amount: money(order.totalAmount),
          method: 'STRIPE',
          status: 'INITIATED',
          transactionId: session.id,
        } as any,
      });

      return {
        url: session.url,
        paymentUrl: session.url,
        message: 'Payment session created',
        success: true,
      };
    } catch (error) {
      this.logger.error(`Stripe checkout failed: ${error.message}`);
      throw new BadRequestException(METHOD_UNAVAILABLE_MESSAGE);
    }
  }


  /** SSLCommerz / bKash / Nagad initiate. Honest error if not configured. */
  async initGatewayPayment(order: any, method: GatewayMethod) {
    const cfg = gatewayConfig(method);
    if (!cfg.configured) return notConfigured(method);
    const appUrl = (process.env.BACKEND_URL || this.appUrl).replace(/\/$/, '');
    try {
      if (method === 'SSLCOMMERZ') {
        const tranId = `SP-${Date.now()}-${order.id.slice(0, 8)}`;
        const res = await fetch(`${cfg.baseUrl}/gwprocess/v4/api.php`, {
          method: 'POST', body: sslcommerzInitPayload(order, tranId, appUrl, this.frontendUrl), signal: AbortSignal.timeout(15000),
        });
        const data: any = await res.json().catch(() => ({}));
        if (!data.GatewayPageURL) throw new BadRequestException(`SSLCommerz init failed: ${data.failedreason || res.status}`);
        await this.prisma.payment.create({ data: { orderId: order.id, amount: money(order.totalAmount), method, status: 'INITIATED', transactionId: tranId } as any }).catch(() => null);
        return { success: true, url: data.GatewayPageURL, paymentUrl: data.GatewayPageURL, transactionId: tranId };
      }
      if (method === 'BKASH') {
        const tokenRes = await fetch(`${cfg.baseUrl}/tokenized/checkout/token/grant`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', username: process.env.BKASH_USERNAME!, password: process.env.BKASH_PASSWORD! },
          body: JSON.stringify({ app_key: process.env.BKASH_APP_KEY, app_secret: process.env.BKASH_APP_SECRET }), signal: AbortSignal.timeout(15000),
        });
        const tokenData: any = await tokenRes.json().catch(() => ({}));
        if (!tokenData.id_token) throw new BadRequestException('bKash token grant failed');
        const res = await fetch(`${cfg.baseUrl}/tokenized/checkout/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: tokenData.id_token, 'X-APP-Key': process.env.BKASH_APP_KEY! },
          body: JSON.stringify(bkashCreatePayload(order, appUrl)), signal: AbortSignal.timeout(15000),
        });
        const data: any = await res.json().catch(() => ({}));
        if (!data.bkashURL) throw new BadRequestException(`bKash create failed: ${data.statusMessage || res.status}`);
        await this.prisma.payment.create({ data: { orderId: order.id, amount: money(order.totalAmount), method, status: 'INITIATED', transactionId: data.paymentID } as any }).catch(() => null);
        return { success: true, url: data.bkashURL, paymentUrl: data.bkashURL, transactionId: data.paymentID };
      }
      // Nagad requires RSA-signed initialize payload; structure ready,
      // refuse until merchant keys are provisioned and signing verified in sandbox.
      this.logger.warn('NAGAD payment start is not implemented');
      return { success: false, paymentUrl: null, url: null, paymentStatus: 'PENDING',
        message: METHOD_UNAVAILABLE_MESSAGE };
    } catch (error) {
      this.logger.error(`${method} payment start failed: ${error.message}`);
      throw new BadRequestException(METHOD_UNAVAILABLE_MESSAGE);
    }
  }

  /**
   * Idempotent gateway completion: amount verified vs order total,
   * duplicate webhook/IPN never double-dispatches.
   */
  async completeGatewayPayment(method: GatewayMethod, body: any) {
    try {
      const result: any = await this.completeGatewayPaymentInternal(method, body);
      if (!result?.duplicate) {
        emitAnalyticsEvent('payment_completed', {
          orderId: result?.orderId, method, status: 'COMPLETED',
        });
      }
      return result;
    } catch (err: any) {
      emitFailureEvent('payment_failed', {
        method,
        code: err?.response?.code || err?.code,
        httpStatus: err?.status,
        status: 'FAILED',
      });
      throw err;
    }
  }

  private async completeGatewayPaymentInternal(method: GatewayMethod, body: any) {
    const parsed = parseGatewayCallback(method, body);
    let { orderId, transactionId, amount } = parsed;
    // SSLCommerz: server-side validation by val_id before trusting IPN.
    if (method === 'SSLCOMMERZ') {
      const cfg = gatewayConfig(method);
      if (!cfg.configured) return notConfigured(method);
      if (!parsed.valId) throw new BadRequestException('Missing val_id');
      const q = new URLSearchParams({ val_id: parsed.valId, store_id: process.env.SSLCOMMERZ_STORE_ID!,
        store_passwd: process.env.SSLCOMMERZ_STORE_PASSWORD!, format: 'json' });
      const res = await fetch(`${cfg.baseUrl}/validator/api/validationserverAPI.php?${q}`, { signal: AbortSignal.timeout(15000) });
      const v: any = await res.json().catch(() => ({}));
      if (!['VALID', 'VALIDATED'].includes(String(v.status || '').toUpperCase())) {
        throw new BadRequestException('SSLCommerz validation failed');
      }
      // The validated transaction must be for THIS order/transaction:
      // a val_id replayed from another (cheaper) order must not pay
      // this one.
      if (orderId && v.value_a && String(v.value_a) !== String(orderId)) {
        throw new BadRequestException('SSLCommerz order reference mismatch');
      }
      if (transactionId && v.tran_id && String(v.tran_id) !== String(transactionId)) {
        throw new BadRequestException('SSLCommerz transaction mismatch');
      }
      if (v.currency && String(v.currency).toUpperCase() !== 'BDT') {
        throw new BadRequestException('SSLCommerz currency mismatch');
      }
      orderId = v.value_a || orderId; transactionId = v.tran_id || transactionId;
      amount = parseFloat(v.amount);
    }
    // Nagad has no verified completion path yet (init refuses too):
    // never trust a caller-supplied callback amount/orderId.
    if (method === 'NAGAD') {
      throw new BadRequestException(
        'NAGAD completion is not verified yet; order remains unpaid');
    }
    if (method === 'BKASH') {
      if (!parsed.valId) {
        throw new BadRequestException('Missing bKash paymentID');
      }
      const cfg = gatewayConfig(method);
      if (!cfg.configured) return notConfigured(method);
      const tokenRes = await fetch(`${cfg.baseUrl}/tokenized/checkout/token/grant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', username: process.env.BKASH_USERNAME!, password: process.env.BKASH_PASSWORD! },
        body: JSON.stringify({ app_key: process.env.BKASH_APP_KEY, app_secret: process.env.BKASH_APP_SECRET }),
      });
      const tokenData: any = await tokenRes.json().catch(() => ({}));
      const res = await fetch(`${cfg.baseUrl}/tokenized/checkout/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: tokenData.id_token, 'X-APP-Key': process.env.BKASH_APP_KEY! },
        body: JSON.stringify({ paymentID: parsed.valId }), signal: AbortSignal.timeout(15000),
      });
      const v: any = await res.json().catch(() => ({}));
      if (String(v.transactionStatus || '').toLowerCase() !== 'completed') {
        throw new BadRequestException(`bKash execute failed: ${v.statusMessage || v.transactionStatus || res.status}`);
      }
      if (orderId && v.merchantInvoiceNumber &&
          String(v.merchantInvoiceNumber) !== String(orderId)) {
        throw new BadRequestException('bKash order reference mismatch');
      }
      if (v.currency && String(v.currency).toUpperCase() !== 'BDT') {
        throw new BadRequestException('bKash currency mismatch');
      }
      amount = parseFloat(v.amount); transactionId = v.trxID || transactionId;
      orderId = v.merchantInvoiceNumber || orderId;
    }
    if (!orderId) throw new BadRequestException('Missing order reference');
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.paymentStatus === 'COMPLETED') {
      return { message: 'Already processed (duplicate webhook ignored)', orderId, duplicate: true };
    }
    if (!amountCoversOrder(amount, order.totalAmount || 0)) {
      throw new BadRequestException(`Amount mismatch: paid ${amount}, order total ${String(order.totalAmount)}`);
    }
    // Unique transactionId makes concurrent duplicate webhooks safe.
    const txnId = transactionId || `${method}-${Date.now()}`;
    try {
      await this.prisma.payment.create({ data: { orderId, amount: money(amount), method, status: 'SETTLED', settledAt: new Date(), transactionId: txnId } as any });
    } catch (err) {
      // Only a genuine duplicate of THIS transaction on THIS order is
      // idempotent. A transactionId already used for another order
      // (replay) or any other DB error must not mark this order paid.
      const existing = await this.prisma.payment.findUnique({
        where: { transactionId: txnId },
      }).catch(() => null);
      if (!existing || existing.orderId !== orderId) throw err;
      const fresh = await this.prisma.order.findUnique({ where: { id: orderId } });
      if (fresh?.paymentStatus === 'COMPLETED') return { message: 'Already processed', orderId, duplicate: true };
      // Payment row exists (created at init) but order not yet marked:
      // flip it INITIATED -> SETTLED, then complete exactly once below.
      await (this.prisma.payment as any).updateMany({
        where: { id: existing.id, status: 'INITIATED' },
        data: { status: 'SETTLED', settledAt: new Date(), amount: money(amount) },
      }).catch(() => null);
    }
    // Atomic claim: concurrent duplicate IPN/webhook deliveries race
    // here; exactly one transitions the order and dispatches.
    const claimed = await this.prisma.order.updateMany({
      where: { id: orderId, paymentStatus: { not: 'COMPLETED' } },
      data: { paymentStatus: 'COMPLETED', printStatus: 'QUEUED', paidAmount: money(amount) },
    });
    if (claimed.count === 0) {
      return { message: 'Already processed (duplicate webhook ignored)', orderId, duplicate: true };
    }
    const updated = await this.prisma.order.findUnique({ where: { id: orderId } });
    const dispatched = await this.dispatchPrint(updated);
    return { message: 'Payment successful', orderId, dispatched };
  }

  /** Flip the Stripe INITIATED row to SETTLED (or create it if the
   *  init row is missing, e.g. session created before this code). */
  private async markStripeSettled(orderId: string, sessionId: string, paidAmount: number) {
    const flipped = await (this.prisma.payment as any).updateMany({
      where: { transactionId: sessionId, orderId, status: 'INITIATED' },
      data: { status: 'SETTLED', settledAt: new Date(), amount: money(paidAmount) },
    }).catch(() => ({ count: 0 }));
    if (!flipped?.count) {
      const existing = await this.prisma.payment
        .findUnique({ where: { transactionId: sessionId } })
        .catch(() => null);
      if (!existing) {
        await this.prisma.payment.create({
          data: {
            orderId, amount: money(paidAmount), method: 'STRIPE',
            status: 'SETTLED', settledAt: new Date(),
            transactionId: sessionId,
          } as any,
        }).catch(() => null);
      }
    }
  }

  async paymentSuccess(payload: any) {
    const { session_id, orderId } = payload;

    try {
      // ১. সেশন ভেরিফাই করা
      const session = await this.stripe.checkout.sessions.retrieve(session_id);

      // Validate session matches order (prevent session reuse)
      if (session.metadata?.orderId !== orderId) {
        throw new BadRequestException('Session does not match order');
      }

      // Idempotency check
      const existingOrder = await this.prisma.order.findUnique({ where: { id: orderId } });
      if (!existingOrder) throw new NotFoundException('Order not found');
      if (existingOrder.paymentStatus === 'COMPLETED') {
        return { message: 'Already processed', orderId };
      }

      if (session.payment_status === 'paid') {
        const paidAmount = fromPaisa(session.amount_total || 0);
        if (String(session.currency || '').toLowerCase() !== 'bdt' ||
            !amountCoversOrder(paidAmount, existingOrder.totalAmount)) {
          throw new BadRequestException('Stripe amount/currency mismatch');
        }
        // ২. অর্ডার এবং পেমেন্ট স্ট্যাটাস আপডেট করা
        const claimed = await this.prisma.order.updateMany({
          where: { id: orderId, paymentStatus: { not: 'COMPLETED' } },
          data: {
            paymentStatus: 'COMPLETED',
            printStatus: 'QUEUED',
            paidAmount: fromPaisa(session.amount_total || 0),
          },
        });
        if (claimed.count === 0) return { message: 'Already processed', orderId };
        await this.markStripeSettled(orderId, session_id, paidAmount);
        const updatedOrder = await this.prisma.order.findUnique({ where: { id: orderId } });

        const jobSent = updatedOrder ? await this.dispatchPrint(updatedOrder) : false;
        if (!jobSent) console.warn(`Kiosk ${updatedOrder?.kioskId ?? 'unknown'} OFFLINE. Order ${orderId} queued.`);
        emitAnalyticsEvent('payment_completed', {
          orderId, method: 'STRIPE', amount: paidAmount, status: 'COMPLETED',
        });
        return { message: 'Payment successful', orderId };
      }

      throw new BadRequestException('Payment not completed');
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) throw error;
      throw new BadRequestException(`Stripe Verification Error: ${error.message}`);
    }
  }

  /** Marker transactionId for a persisted cash intent (amount 0). */
  static cashIntentTxnId(orderId: string): string {
    return `CASH-INTENT-${orderId}`;
  }

  /**
   * Intent only: order stays PENDING/WAITING_FOR_PAYMENT, nothing
   * dispatched and no money is recorded. A zero-amount marker Payment
   * row (unique transactionId, so repeats are idempotent) is persisted
   * so the operator cash-pending list can show exactly the orders
   * whose customers chose cash. It is NOT proof of payment — only
   * operator cash-confirm is.
   */
  async recordCashIntent(orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.paymentStatus === 'COMPLETED') {
      return { message: 'Order already paid', orderId, success: true,
        alreadyPaid: true };
    }
    // Shop switched cash off: no new cash intent. (Confirming an
    // intent recorded before the switch stays allowed — the customer
    // already chose cash; see confirmCashPayment.)
    await this.assertShopPaymentMethod(order, 'CASH');
    await this.prisma.payment.create({
      data: {
        orderId: order.id,
        amount: 0,
        method: 'CASH',
        status: 'INITIATED',
        transactionId: PaymentsService.cashIntentTxnId(order.id),
      } as any,
    }).catch((err: any) => {
      // Unique txnId: duplicate intent is a no-op. Any other DB error
      // must surface — reporting success would leave the operator
      // cash-pending list without this order.
      if (err?.code === 'P2002') return null;
      throw err;
    });
    return {
      message: 'Cash intent recorded. Operator must confirm cash receipt via /cash-confirm.',
      orderId,
      success: true,
      requiresOperatorConfirmation: true,
      paymentStatus: order.paymentStatus,
      printStatus: order.printStatus,
      totalAmount: money(order.totalAmount),
    };
  }

  /** Called only from authenticated kiosk/admin cash-confirm endpoint. */
  async confirmCashPayment(orderId: string, kioskScope?: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    // A kiosk operator may only confirm cash for its own shop
    // (admin JWT callers pass no scope). Defence in depth with the
    // guard's owner-derived device resolution.
    if (kioskScope && order.kioskId !== kioskScope) {
      throw new ForbiddenException('Order belongs to another kiosk');
    }
    if (order.paymentStatus === 'COMPLETED') {
      // Idempotent: a double-tap / retry is success, never a second
      // payment row or a second dispatch.
      return { message: 'Order already paid', orderId, success: true,
        alreadyPaid: true, dispatched: false };
    }
    if (['PRINTING', 'COMPLETED'].includes(order.printStatus)) {
      // Already printing/printed without a completed payment (manual
      // operator print): re-queueing here would double-print.
      throw new ConflictException(
        'Order is already printing/printed; cash-confirm refused to avoid a duplicate print');
    }
    // Atomic claim + payment row in one transaction: a double-tap /
    // retry can never create two cash payments or double-dispatch.
    const claimed = await this.prisma.$transaction(async (tx: any) => {
      const res = await tx.order.updateMany({
        where: { id: orderId, paymentStatus: { not: 'COMPLETED' } },
        data: {
          paymentStatus: 'COMPLETED',
          printStatus: 'QUEUED',
          paidAmount: money(order.totalAmount),
        },
      });
      if (res.count === 0) return 0;
      await tx.payment.create({
        data: {
          orderId: order.id,
          amount: money(order.totalAmount),
          method: 'CASH',
          status: 'SETTLED',
          settledAt: new Date(),
          transactionId: `CASH-CONFIRMED-${Date.now()}-${order.id.slice(0, 8)}`,
        } as any,
      });
      return res.count;
    });
    if (claimed === 0) {
      return { message: 'Order already paid', orderId, success: true,
        alreadyPaid: true, dispatched: false };
    }
    const updatedOrder = await this.prisma.order.findUnique({ where: { id: orderId } });
    const dispatched = await this.dispatchPrint(updatedOrder);
    emitAnalyticsEvent('payment_completed', {
      orderId, method: 'CASH', amount: money(order.totalAmount), status: 'COMPLETED',
    });
    // Not sent because the photo sheet does not exist yet (or awaits
    // review): tell the counter that, not "machine offline".
    const awaitingPhoto = !dispatched && order.serviceType === 'PHOTO_STUDIO' &&
      !photoPrintFile(await this.prisma.photoJob
        .findUnique({ where: { orderId } }).catch(() => null));
    return {
      message: dispatched
        ? 'Cash confirmed and print job dispatched.'
        : awaitingPhoto
          ? 'Cash confirmed; the photo prints once it is ready.'
          : 'Cash confirmed; kiosk offline, order queued for pending poll.',
      orderId,
      success: true,
      alreadyPaid: false,
      dispatched,
      awaitingPhoto,
    };
  }

  /**
   * Operator queue: orders awaiting cash confirmation.
   * Default = customers who chose cash (persisted CASH-INTENT marker),
   * still unpaid and WAITING_FOR_PAYMENT. `includeUnmarked` also
   * lists other unpaid waiting orders (walk-ins / intents recorded
   * before markers existed). `kioskScope` is the authenticated kiosk
   * (device secret); when set the list is forced to that kiosk and a
   * conflicting `kioskId` query is ignored. Admins (no scope) may
   * filter by `kioskId` or see all kiosks. Oldest first (FIFO).
   * Orders older than the originals-retention window are excluded by
   * default (their files are gone); maxAgeDays is capped at 30.
   */
  async listCashPending(opts: {
    kioskScope?: string;
    kioskId?: string;
    limit?: number;
    /** Admins may see the whole number; a shop PC sees the last 4. */
    fullPhone?: boolean;
    includeUnmarked?: boolean;
    maxAgeDays?: number;
  } = {}) {
    const limit = Math.min(100, Math.max(1,
      Math.floor(Number(opts.limit)) || 50));
    const maxAgeDays = Math.min(30, Math.max(1,
      Math.floor(Number(opts.maxAgeDays)) || retentionDays('originals')));
    const since = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000);
    const kioskId = opts.kioskScope || opts.kioskId || undefined;
    const orders = await this.prisma.order.findMany({
      where: {
        ...(kioskId ? { kioskId } : {}),
        paymentStatus: { in: ['PENDING', 'PARTIAL'] },
        printStatus: 'WAITING_FOR_PAYMENT',
        createdAt: { gte: since },
        ...(opts.includeUnmarked
          ? {}
          : { payments: { some: {
              transactionId: { startsWith: 'CASH-INTENT-' } } } }),
      },
      include: {
        payments: {
          where: { transactionId: { startsWith: 'CASH-INTENT-' } },
          select: { createdAt: true },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
        photoJob: { select: { token: true } },
        designJob: { select: { token: true } },
        documentJob: { select: { token: true } },
        templateJob: { select: { token: true } },
        customer: { select: { name: true, phone: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    const now = Date.now();
    const mapped = orders.map((o: any) => {
      const createdAt = new Date(o.createdAt);
      const phone = o.customer?.phone || o.userPhone || null;
      return {
        orderId: o.id,
        id: o.id,
        orderNumber: o.orderNumber,
        token: o.photoJob?.token || o.designJob?.token ||
          o.documentJob?.token || o.templateJob?.token || null,
        serviceType: o.serviceType,
        kioskId: o.kioskId,
        totalAmount: money(o.totalAmount),
        paidAmount: money(o.paidAmount),
        amountDue: Math.max(0, subMoney(o.totalAmount, o.paidAmount)),
        currency: 'BDT',
        paymentStatus: o.paymentStatus,
        printStatus: o.printStatus,
        cashIntent: (o.payments?.length ?? 0) > 0,
        cashIntentAt: o.payments?.[0]?.createdAt ?? null,
        fileName: o.fileName ?? null,
        copyCount: o.copyCount,
        paperSize: o.paperSize,
        customerName: o.customer?.name ?? null,
        phoneLast4: phone ? String(phone).slice(-4) : null,
        ...(opts.fullPhone ? { userPhone: phone } : {}),
        createdAt,
        ageSeconds: Math.max(0, Math.floor((now - createdAt.getTime()) / 1000)),
      };
    });
    return { success: true, count: mapped.length, orders: mapped };
  }

  // Stripe Webhook handler with signature verification
  async handleWebhook(rawBody: Buffer, signature: string) {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) throw new Error('STRIPE_WEBHOOK_SECRET not configured');

    let event: any;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch (err: any) {
      throw new BadRequestException(`Webhook signature verification failed: ${err.message}`);
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as any;
      const orderId = session.metadata?.orderId;
      if (!orderId) return { received: true };

      // checkout.session.completed can fire for unpaid async methods.
      if (session.payment_status !== 'paid') return { received: true };
      // Idempotency check
      const order = await this.prisma.order.findUnique({ where: { id: orderId } });
      if (!order || order.paymentStatus === 'COMPLETED') return { received: true };
      const paidAmount = fromPaisa(session.amount_total || 0);
      if (String(session.currency || '').toLowerCase() !== 'bdt' ||
          !amountCoversOrder(paidAmount, order.totalAmount)) {
        throw new BadRequestException('Stripe amount/currency mismatch');
      }

      const claimed = await this.prisma.order.updateMany({
        where: { id: orderId, paymentStatus: { not: 'COMPLETED' } },
        data: {
          paymentStatus: 'COMPLETED',
          printStatus: 'QUEUED',
          paidAmount: fromPaisa(session.amount_total || 0),
        },
      });
      if (claimed.count === 0) return { received: true };
      await this.markStripeSettled(orderId, session.id, paidAmount);

      const updated = await this.prisma.order.findUnique({ where: { id: orderId } });
      await this.dispatchPrint(updated || order);
      emitAnalyticsEvent('payment_completed', {
        orderId, method: 'STRIPE', amount: paidAmount, status: 'COMPLETED',
      });
    }

    return { received: true };
  }

  // To fetch all payments (admin use)
  async findAll(page = 1, limit = 50) {
    const pageNum = Math.max(1, Math.floor(Number(page)) || 1);
    const limitNum = Math.min(100, Math.max(1, Math.floor(Number(limit)) || 50));
    const skip = (pageNum - 1) * limitNum;
    return this.prisma.payment.findMany({
      skip,
      take: limitNum,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id } });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }
}
