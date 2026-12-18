/** Pure day-end / queue math (unit-testable, no Nest/Prisma). */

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

export const round2 = (n: number) => Math.round(n * 100) / 100;

export interface DayEndPayment {
  amount: number;
  method: string; // CASH | BKASH | NAGAD | SSLCOMMERZ | STRIPE
  orderId: string;
  kioskId: string;
  serviceType?: string;
}

export interface DayEndSummary {
  kioskId: string | null;
  commissionRate: number | null; // percent; null when mixed kiosks
  ordersPaid: number;
  paymentsCount: number;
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
  commissionRate: number,
  kioskId: string | null,
): DayEndSummary {
  const byMethod: Record<string, number> = {};
  const byService: Record<string, number> = {};
  const orderIds = new Set<string>();
  let cash = 0;
  let gateway = 0;
  for (const p of payments) {
    const amount = Number(p.amount) || 0;
    byMethod[p.method] = round2((byMethod[p.method] || 0) + amount);
    if (p.serviceType) {
      byService[p.serviceType] = round2(
        (byService[p.serviceType] || 0) + amount,
      );
    }
    orderIds.add(p.orderId);
    if (p.method === 'CASH') cash += amount;
    else gateway += amount;
  }
  const gross = cash + gateway;
  const commission = (gross * commissionRate) / 100;
  const net = commission - gateway;
  return {
    kioskId,
    commissionRate,
    ordersPaid: orderIds.size,
    paymentsCount: payments.length,
    cashCollected: round2(cash),
    gatewayCollected: round2(gateway),
    grossCollected: round2(gross),
    byMethod,
    byService,
    commissionAmount: round2(commission),
    shopShare: round2(gross - commission),
    netSettlement: round2(net),
    shopDue: round2(Math.max(0, net)),
    platformDueToShop: round2(Math.max(0, -net)),
  };
}

/** Merge per-kiosk summaries into totals (commission already per-rate). */
export function mergeDayEnd(rows: DayEndSummary[]): DayEndSummary {
  const sum = (k: keyof DayEndSummary) =>
    round2(rows.reduce((a, r) => a + (Number(r[k]) || 0), 0));
  const byMethod: Record<string, number> = {};
  const byService: Record<string, number> = {};
  for (const r of rows) {
    for (const [k, v] of Object.entries(r.byMethod))
      byMethod[k] = round2((byMethod[k] || 0) + v);
    for (const [k, v] of Object.entries(r.byService))
      byService[k] = round2((byService[k] || 0) + v);
  }
  const net = sum('netSettlement');
  return {
    kioskId: null,
    commissionRate: rows.length === 1 ? rows[0].commissionRate : null,
    ordersPaid: rows.reduce((a, r) => a + r.ordersPaid, 0),
    paymentsCount: rows.reduce((a, r) => a + r.paymentsCount, 0),
    cashCollected: sum('cashCollected'),
    gatewayCollected: sum('gatewayCollected'),
    grossCollected: sum('grossCollected'),
    byMethod,
    byService,
    commissionAmount: sum('commissionAmount'),
    shopShare: sum('shopShare'),
    netSettlement: net,
    shopDue: round2(Math.max(0, net)),
    platformDueToShop: round2(Math.max(0, -net)),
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
