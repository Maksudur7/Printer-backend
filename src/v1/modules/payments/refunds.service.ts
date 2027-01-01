import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { envValue, gatewayConfig, GatewayMethod, stripeConfigured } from './gateways';
import { emitAnalyticsEvent } from '../../common/monitoring';
import { money, subMoney, toPaisa } from '../../common/money';

/**
 * Gateway/manual refund structure (no merchant keys required to run).
 *
 * State machine:
 *   REQUESTED --approve--> APPROVED --process--> PROCESSING
 *   PROCESSING --gateway ok--> COMPLETED
 *   PROCESSING --gateway error--> FAILED
 *   APPROVED/PROCESSING --no keys / cash / unverified gateway--> MANUAL
 *   MANUAL --manual-confirm (admin, money actually returned)--> COMPLETED
 *   REQUESTED/APPROVED/MANUAL --reject/fail--> FAILED
 *
 * Honesty rules:
 *  - Without gateway keys (or for cash, or a gateway whose refund API
 *    is not sandbox-verified yet) a refund becomes MANUAL with a
 *    clear note. It is NEVER marked COMPLETED by the system alone.
 *  - Order/payment status changes only on COMPLETED (gateway success
 *    or admin manual-confirm): full refund -> REFUNDED, partial ->
 *    paidAmount reduced, status stays COMPLETED.
 *  - Stripe refund is implemented via the official API when
 *    STRIPE_SECRET_KEY is set (session -> payment_intent -> refund).
 *    SSLCommerz/bKash/Nagad refund APIs are not yet verified in
 *    sandbox with merchant keys, so they route to MANUAL until then.
 */

export type RefundStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'MANUAL';

export const ACTIVE_REFUND_STATUSES: RefundStatus[] = [
  'REQUESTED',
  'APPROVED',
  'PROCESSING',
  'MANUAL',
];

const TRANSITIONS: Record<RefundStatus, RefundStatus[]> = {
  REQUESTED: ['APPROVED', 'FAILED'],
  APPROVED: ['PROCESSING', 'MANUAL', 'FAILED'],
  PROCESSING: ['COMPLETED', 'FAILED', 'MANUAL'],
  MANUAL: ['COMPLETED', 'FAILED'],
  COMPLETED: [],
  FAILED: [],
};

export function canTransitionRefund(
  from: RefundStatus,
  to: RefundStatus,
): boolean {
  return (TRANSITIONS[from] || []).includes(to);
}

export function assertRefundTransition(
  from: RefundStatus,
  to: RefundStatus,
): void {
  if (!canTransitionRefund(from, to)) {
    throw new ConflictException({
      code: 'REFUND_INVALID_TRANSITION',
      message: `Refund cannot move from ${from} to ${to}`,
    });
  }
}

/** Why a refund must be handled manually, or null if gateway-ready. */
export function manualRefundReason(method: string): string | null {
  const m = String(method || '').toUpperCase();
  if (m === 'CASH') {
    return 'Cash payment: return cash at the counter, then manual-confirm.';
  }
  if (m === 'STRIPE') {
    return stripeConfigured()
      ? null
      : 'Stripe is not configured (STRIPE_SECRET_KEY missing): refund manually, then manual-confirm.';
  }
  if (['SSLCOMMERZ', 'BKASH', 'NAGAD'].includes(m)) {
    const cfg = gatewayConfig(m as GatewayMethod);
    if (!cfg.configured) {
      return `${m} is not configured (missing: ${cfg.missing.join(', ')}): refund manually via the gateway/merchant channel, then manual-confirm.`;
    }
    return `${m} refund API is not sandbox-verified yet: refund via the merchant portal, then manual-confirm.`;
  }
  return `Unknown payment method ${m || '(none)'}: refund manually, then manual-confirm.`;
}

@Injectable()
export class RefundsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly stripeClient?: any,
  ) {}

  private delegate(): any {
    const d = (this.prisma as any)?.refundRequest;
    if (!d?.create) {
      throw new ServiceUnavailableException({
        code: 'REFUND_TABLE_UNAVAILABLE',
        retryable: false,
        message:
          'Refund table is not migrated yet (run the idempotency/refund migration). No refund was recorded.',
      });
    }
    return d;
  }

  private present(row: any) {
    return {
      id: row.id,
      orderId: row.orderId,
      paymentId: row.paymentId ?? null,
      amount: row.amount,
      method: row.method,
      status: row.status,
      reason: row.reason ?? null,
      note: row.note ?? null,
      gatewayRef: row.gatewayRef ?? null,
      requestedBy: row.requestedBy ?? null,
      approvedBy: row.approvedBy ?? null,
      completedAt: row.completedAt ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      manual: row.status === 'MANUAL',
      // Enough to find the customer and the payment (list only).
      ...(row.order
        ? {
            orderNumber: row.order.orderNumber,
            fileName: row.order.fileName ?? null,
            shopName: row.order.kiosk?.name ?? null,
            phone: row.order.customer?.phone ?? row.order.userPhone ?? null,
            transactionId: row.payment?.transactionId ?? null,
          }
        : {}),
    };
  }

  async create(
    input: {
      orderId?: string;
      /** What staff and customers read out, instead of the id. */
      orderNumber?: number | string;
      amount?: number;
      reason?: string;
      /** From the refund screen: cash is the shop's own to give back. */
      onlineOnly?: boolean;
    },
    adminId?: string,
  ) {
    const orderNumber = Number(input?.orderNumber);
    if (!input?.orderId && !(Number.isInteger(orderNumber) && orderNumber > 0)) {
      throw new BadRequestException('orderId is required');
    }
    const order = await this.prisma.order.findUnique({
      where: input.orderId ? { id: input.orderId } : { orderNumber },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });
    if (!order) throw new NotFoundException('এই নম্বরের কোনো অর্ডার নেই');
    if (!['COMPLETED', 'PARTIAL'].includes(order.paymentStatus)) {
      throw new BadRequestException(
        order.paymentStatus === 'REFUNDED'
          ? 'এই অর্ডারের টাকা আগেই ফেরত দেওয়া হয়েছে'
          : 'এই অর্ডারের টাকা এখনো পাওয়া যায়নি, তাই ফেরত দেওয়ার কিছু নেই',
      );
    }
    const paid = money(order.paidAmount) > 0
      ? money(order.paidAmount)
      : money(order.totalAmount);
    const amount =
      input.amount === undefined || input.amount === null
        ? paid
        : money(input.amount);
    if (!Number.isFinite(amount) || amount <= 0 || toPaisa(amount) > toPaisa(paid) + 1) {
      throw new BadRequestException(
        `ফেরতের টাকা ০-এর বেশি এবং সর্বোচ্চ ${paid} টাকা হতে পারবে`,
      );
    }
    // Settled payment = latest non-marker payment row.
    const payment = (order.payments || []).find(
      (p: any) =>
        Number(p.amount) > 0 &&
        !String(p.transactionId || '').startsWith('CASH-INTENT-'),
    );
    const method = payment?.method || 'CASH';
    if (input.onlineOnly && method === 'CASH') {
      throw new BadRequestException(
        'এই অর্ডারের টাকা নগদে দোকানে দেওয়া হয়েছে। ফেরত দোকানই দেবে।',
      );
    }
    const delegate = this.delegate();
    const active = await delegate.findFirst({
      where: { orderId: order.id, status: { in: ACTIVE_REFUND_STATUSES } },
    });
    if (active) {
      throw new ConflictException({
        code: 'REFUND_ALREADY_ACTIVE',
        refundId: active.id,
        message: 'এই অর্ডারের একটি ফেরত আগে থেকেই চলছে। নিচের তালিকায় দেখুন।',
      });
    }
    const row = await delegate.create({
      data: {
        orderId: order.id,
        paymentId: payment?.id ?? null,
        amount,
        method,
        status: 'REQUESTED',
        reason: input.reason ? String(input.reason).slice(0, 500) : null,
        requestedBy: adminId ?? null,
      },
    });
    emitAnalyticsEvent('refund_requested', {
      orderId: order.id,
      refundId: row.id,
      method: row.method,
      amount,
      status: row.status,
    });
    return this.present(row);
  }

  async list(status?: string) {
    const delegate = this.delegate();
    const rows = await delegate.findMany({
      where: status ? { status: String(status).toUpperCase() } : {},
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        payment: { select: { transactionId: true } },
        order: {
          select: {
            orderNumber: true, fileName: true, userPhone: true,
            customer: { select: { phone: true } },
            kiosk: { select: { name: true } },
          },
        },
      },
    });
    return rows.map((r: any) => this.present(r));
  }

  async get(id: string) {
    const row = await this.delegate().findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Refund not found');
    return this.present(row);
  }

  private async transition(
    id: string,
    to: RefundStatus,
    data: Record<string, unknown> = {},
  ) {
    const delegate = this.delegate();
    const row = await delegate.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Refund not found');
    assertRefundTransition(row.status, to);
    // Atomic claim so two admins cannot process the same refund.
    const claimed = await delegate.updateMany({
      where: { id, status: row.status },
      data: { status: to, ...data },
    });
    if (!claimed.count) {
      throw new ConflictException({
        code: 'REFUND_INVALID_TRANSITION',
        message: 'Refund status changed concurrently; reload and retry',
      });
    }
    return delegate.findUnique({ where: { id } });
  }

  /** Approve, then immediately attempt processing (gateway or MANUAL). */
  async approve(id: string, adminId?: string) {
    const approved = await this.transition(id, 'APPROVED', {
      approvedBy: adminId ?? null,
    });
    return this.process(approved);
  }

  private async process(row: any) {
    const manualReason = manualRefundReason(row.method);
    if (manualReason) {
      const manual = await this.transition(row.id, 'MANUAL', {
        note: manualReason,
      });
      emitAnalyticsEvent('refund_manual', {
        orderId: row.orderId,
        refundId: row.id,
        method: row.method,
        amount: row.amount,
        status: 'MANUAL',
      });
      return this.present(manual);
    }
    const processing = await this.transition(row.id, 'PROCESSING');
    try {
      const gatewayRef = await this.gatewayRefund(processing);
      return this.complete(processing, gatewayRef, 'Gateway refund completed');
    } catch (err: any) {
      const failed = await this.transition(row.id, 'FAILED', {
        note: `Gateway refund failed: ${String(err?.message || err).slice(0, 300)}`,
      });
      emitAnalyticsEvent('refund_failed', {
        orderId: row.orderId,
        refundId: row.id,
        method: row.method,
        amount: row.amount,
        status: 'FAILED',
      });
      return this.present(failed);
    }
  }

  private async gatewayRefund(row: any): Promise<string> {
    if (String(row.method).toUpperCase() !== 'STRIPE') {
      // manualRefundReason() routes everything else to MANUAL, so
      // reaching here means a new gateway was enabled without an
      // adapter — refuse rather than fake success.
      throw new Error(`No verified refund adapter for ${row.method}`);
    }
    const stripe =
      this.stripeClient ||
      new (require('stripe'))(envValue('STRIPE_SECRET_KEY'));
    const payment = row.paymentId
      ? await this.prisma.payment.findUnique({ where: { id: row.paymentId } })
      : null;
    const sessionId = payment?.transactionId;
    if (!sessionId) throw new Error('Original Stripe session not found');
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const paymentIntent =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id;
    if (!paymentIntent) throw new Error('Stripe payment_intent not found');
    const refund = await stripe.refunds.create({
      payment_intent: paymentIntent,
      amount: toPaisa(row.amount), // Stripe minor units = paisa
    });
    if (!['succeeded', 'pending'].includes(String(refund.status))) {
      throw new Error(`Stripe refund status: ${refund.status}`);
    }
    return refund.id;
  }

  /** Admin confirms the money was actually returned manually. */
  async manualConfirm(
    id: string,
    input: { confirmed?: boolean; note?: string; reference?: string },
    adminId?: string,
  ) {
    if (input?.confirmed !== true) {
      throw new BadRequestException(
        'confirmed=true is required: only confirm after the customer actually received the refund',
      );
    }
    const delegate = this.delegate();
    const row = await delegate.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Refund not found');
    if (row.status !== 'MANUAL') {
      throw new ConflictException({
        code: 'REFUND_INVALID_TRANSITION',
        message: `Only a MANUAL refund can be manual-confirmed (current: ${row.status})`,
      });
    }
    const note = [
      input.note ? String(input.note).slice(0, 400) : 'Manual refund confirmed by admin',
      adminId ? `by ${adminId}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    return this.complete(
      row,
      input.reference ? String(input.reference).slice(0, 200) : null,
      note,
    );
  }

  async fail(id: string, note?: string) {
    const row = await this.transition(id, 'FAILED', {
      note: note ? String(note).slice(0, 500) : 'Refund rejected/failed by admin',
    });
    return this.present(row);
  }

  /** COMPLETED is the only point order money state changes. */
  private async complete(row: any, gatewayRef: string | null, note: string) {
    const completed = await this.transition(row.id, 'COMPLETED', {
      gatewayRef,
      note,
      completedAt: new Date(),
    });
    const order = await this.prisma.order.findUnique({
      where: { id: row.orderId },
    });
    if (order) {
      const paid = money(order.paidAmount);
      const remaining = subMoney(paid, row.amount);
      await this.prisma.order.update({
        where: { id: order.id },
        data:
          toPaisa(remaining) <= 1
            ? { paymentStatus: 'REFUNDED', paidAmount: 0 }
            : { paidAmount: remaining },
      });
    }
    // Payment state mirrors a FULL refund; partial keeps SETTLED.
    if (row.paymentId && order && toPaisa(subMoney(order.paidAmount, row.amount)) <= 1) {
      await (this.prisma.payment as any)
        .updateMany?.({
          where: { id: row.paymentId, status: 'SETTLED' },
          data: { status: 'REFUNDED' },
        })
        ?.catch(() => null);
    }
    emitAnalyticsEvent('refund_completed', {
      orderId: row.orderId,
      refundId: row.id,
      method: row.method,
      amount: row.amount,
      status: 'COMPLETED',
    });
    return this.present(completed);
  }
}
