/** Pure day-end / queue math (unit-testable, no Nest/Prisma).
 *  All sums are integer-paisa exact (see common/money). */
import {
  MoneyInput,
  addMoney,
  fromPaisa,
  money,
  percentOf,
  subMoney,
  toPaisa,
} from '../../common/money';

export const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000; // Asia/Dhaka = UTC+6, no DST

/** Today's date in Asia/Dhaka as YYYY-MM-DD. */
export function dhakaToday(now = new Date()): string {
  return new Date(now.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC [start, end) range for one Asia/Dhaka calendar day. */
export function dhakaDayRange(date: string): { start: Date; end: Date } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '').trim());
  if (!m) throw new Error('date must be YYYY-MM-DD');
  const startUtc = Date.UTC(+m[1], +m[2] - 1, +m[3]) - DHAKA_OFFSET_MS;
  const d = new Date(startUtc + DHAKA_OFFSET_MS);
  if (
    d.getUTCFullYear() !== +m[1] ||
    d.getUTCMonth() !== +m[2] - 1 ||
    d.getUTCDate() !== +m[3]
  ) {
    throw new Error('date must be a real calendar date (YYYY-MM-DD)');
  }
  return {
    start: new Date(startUtc),
    end: new Date(startUtc + 24 * 3600 * 1000),
  };
}

/** UTC [start, end) range for one Asia/Dhaka calendar month (YYYY-MM). */
export function dhakaMonthRange(month: string): { start: Date; end: Date } {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new Error('month must be YYYY-MM');
  return {
    start: new Date(Date.UTC(+m[1], +m[2] - 1, 1) - DHAKA_OFFSET_MS),
    end: new Date(Date.UTC(+m[1], +m[2], 1) - DHAKA_OFFSET_MS),
  };
}

/** Paid orders nobody printed: failed, or untouched for an hour. */
export const stuckOrders = (now = Date.now()) => ({
  paymentStatus: 'COMPLETED' as const,
  OR: [
    { printStatus: 'FAILED' as const },
    { printStatus: { in: ['QUEUED' as const, 'PRINTING' as const] }, updatedAt: { lt: new Date(now - 3_600_000) } },
  ],
});

export const round2 = (n: MoneyInput) => money(n);

export interface DayEndPayment {
  amount: MoneyInput; // taka, Decimal from DB or number
  method: string; // CASH | BKASH | NAGAD | SSLCOMMERZ | STRIPE
  orderId: string;
  kioskId: string;
  serviceType?: string;
  /** Commission % fixed when it was paid; missing = the shop's rate now. */
  commissionRate?: MoneyInput | null;
}

export interface DayEndSummary {
  kioskId: string | null;
  commissionRate: number | null; // percent; null when mixed kiosks
  ordersPaid: number;
  paymentsCount: number;
  cashOrders: number;
  gatewayOrders: number;
  cashCollected: number;
  gatewayCollected: number;
  grossCollected: number;
  byMethod: Record<string, number>;
  byService: Record<string, number>;
  commissionAmount: number;
  shopShare: number;
  /** Signed settlement: positive = shop pays platform,
   *  negative = platform pays shop. = commission - gatewayCollected
   *  (shop already holds the cash; platform holds gateway money). */
  netSettlement: number;
  shopDue: number; // max(0, netSettlement): shop -> platform today
  platformDueToShop: number; // max(0, -netSettlement)
}

export function summarizeDayEnd(
  payments: DayEndPayment[],
  commissionRate: MoneyInput,
  kioskId: string | null,
): DayEndSummary {
  const byMethod: Record<string, number> = {};
  const byService: Record<string, number> = {};
  const orderIds = new Set<string>();
  let cashPaisa = 0;
  let gatewayPaisa = 0;
  const byRate = new Map<number, MoneyInput[]>();
  for (const p of payments) {
    const paisa = toPaisa(p.amount);
    byMethod[p.method] = addMoney(byMethod[p.method] || 0, p.amount);
    if (p.serviceType) {
      byService[p.serviceType] = addMoney(
        byService[p.serviceType] || 0,
        p.amount,
      );
    }
    orderIds.add(p.orderId);
    const rate = money(p.commissionRate ?? commissionRate);
    byRate.set(rate, [...(byRate.get(rate) ?? []), p.amount]);
    if (p.method === 'CASH') cashPaisa += paisa;
    else gatewayPaisa += paisa;
  }
  const gross = fromPaisa(cashPaisa + gatewayPaisa);
  const commission = addMoney(
    ...[...byRate].map(([rate, amounts]) => percentOf(addMoney(...amounts), rate)),
  );
  const net = subMoney(commission, fromPaisa(gatewayPaisa));
  return {
    kioskId,
    commissionRate: money(commissionRate),
    ordersPaid: orderIds.size,
    paymentsCount: payments.length,
    cashOrders: payments.filter((p) => p.method === 'CASH').length,
    gatewayOrders: payments.filter((p) => p.method !== 'CASH').length,
    cashCollected: fromPaisa(cashPaisa),
    gatewayCollected: fromPaisa(gatewayPaisa),
    grossCollected: gross,
    byMethod,
    byService,
    commissionAmount: commission,
    shopShare: subMoney(gross, commission),
    netSettlement: net,
    shopDue: Math.max(0, net),
    platformDueToShop: Math.max(0, -net),
  };
}

/** Merge per-kiosk summaries into totals (commission already per-rate). */
export function mergeDayEnd(rows: DayEndSummary[]): DayEndSummary {
  const sum = (k: keyof DayEndSummary) =>
    addMoney(...rows.map((r) => (r[k] as number) || 0));
  const byMethod: Record<string, number> = {};
  const byService: Record<string, number> = {};
  for (const r of rows) {
    for (const [k, v] of Object.entries(r.byMethod))
      byMethod[k] = addMoney(byMethod[k] || 0, v);
    for (const [k, v] of Object.entries(r.byService))
      byService[k] = addMoney(byService[k] || 0, v);
  }
  const net = sum('netSettlement');
  return {
    kioskId: null,
    commissionRate: rows.length === 1 ? rows[0].commissionRate : null,
    ordersPaid: rows.reduce((a, r) => a + r.ordersPaid, 0),
    paymentsCount: rows.reduce((a, r) => a + r.paymentsCount, 0),
    cashOrders: rows.reduce((a, r) => a + r.cashOrders, 0),
    gatewayOrders: rows.reduce((a, r) => a + r.gatewayOrders, 0),
    cashCollected: sum('cashCollected'),
    gatewayCollected: sum('gatewayCollected'),
    grossCollected: sum('grossCollected'),
    byMethod,
    byService,
    commissionAmount: sum('commissionAmount'),
    shopShare: sum('shopShare'),
    netSettlement: net,
    // Shops settle one by one: what one owes never cancels another's.
    shopDue: sum('shopDue'),
    platformDueToShop: sum('platformDueToShop'),
  };
}

/**
 * Queue wait heuristic: 1 minute handling per job ahead + 15 seconds
 * per printed page ahead. Deliberately simple; the frontend should
 * present it as an estimate ("approx. X min").
 */
export function estimateWaitMinutes(
  jobsAhead: number,
  pagesAhead: number,
): number {
  if (jobsAhead <= 0 && pagesAhead <= 0) return 1;
  return Math.max(1, Math.ceil(jobsAhead * 1 + pagesAhead * 0.25));
}
