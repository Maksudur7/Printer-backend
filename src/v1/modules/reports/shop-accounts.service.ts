import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { addMoney, money, percentOf, subMoney } from '../../common/money';
import { dhakaDayRange, dhakaMonthRange, dhakaToday, mergeDayEnd, stuckOrders } from './reports.util';

export interface TakenRow {
  kioskId: string;
  cash: boolean;
  /** Commission % when the money came in. */
  rate: any;
  amount: any;
  orders: number;
}
export interface SettledRow { kioskId: string; direction: string; amount: any }

/**
 * One shop's running account with the platform. The shop keeps its cash
 * and owes commission on everything; the platform holds online money and
 * owes it to the shop. balance > 0: the shop owes. balance < 0: we owe.
 */
export function shopAccount(taken: TakenRow[], settled: SettledRow[]) {
  const total = (rows: { amount: any }[]) => addMoney(...rows.map((r) => r.amount));
  const cash = total(taken.filter((r) => r.cash));
  const online = total(taken.filter((r) => !r.cash));
  const commission = addMoney(...taken.map((r) => percentOf(r.amount, r.rate)));
  const paidByShop = total(settled.filter((s) => s.direction === 'FROM_SHOP'));
  const paidToShop = total(settled.filter((s) => s.direction === 'TO_SHOP'));
  const due = subMoney(commission, online);
  return {
    orders: taken.reduce((n, r) => n + r.orders, 0),
    cash, online, commission, paidByShop, paidToShop,
    balance: addMoney(subMoney(due, paidByShop), paidToShop),
  };
}

@Injectable()
export class ShopAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Money still held by an order (partial refunds are already off it),
   * counted when it was paid. Without a range: since the beginning.
   */
  private taken(range?: { start: Date; end: Date }): Promise<TakenRow[]> {
    const when = range
      ? Prisma.sql`WHERE t.at >= ${range.start} AND t.at < ${range.end}`
      : Prisma.empty;
    return this.prisma.$queryRaw`
      SELECT t."kioskId", t.cash, t.rate, SUM(t.amount) AS amount, COUNT(*)::int AS orders
      FROM (
        SELECT DISTINCT ON (o.id) o."kioskId", (p.method = 'CASH') AS cash,
               COALESCE(p."commissionRate", k."commissionRate") AS rate,
               o."paidAmount" AS amount,
               COALESCE(p."settledAt", p."createdAt") AS at
        FROM "Order" o
        JOIN "Payment" p ON p."orderId" = o.id AND p.status = 'SETTLED' AND p.amount > 0
        JOIN "Kiosk" k ON k."deviceId" = o."kioskId"
        WHERE o."paymentStatus" = 'COMPLETED'
        ORDER BY o.id, p."settledAt"
      ) t
      ${when}
      GROUP BY 1, 2, 3`;
  }

  /** One calendar month, shop by shop, in the shape of the day-end report. */
  async month(monthRaw?: string, kioskId?: string) {
    const month = monthRaw?.trim() || dhakaToday().slice(0, 7);
    let range: { start: Date; end: Date };
    try {
      range = dhakaMonthRange(month);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
    const [shops, taken] = await Promise.all([
      this.prisma.kiosk.findMany({
        where: kioskId ? { deviceId: kioskId } : {},
        select: { deviceId: true, name: true, deletedAt: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.taken(range),
    ]);
    const perKiosk = shops
      .map((shop) => {
        const rows = taken.filter((r) => r.kioskId === shop.deviceId);
        const a = shopAccount(rows, []);
        const total = addMoney(a.cash, a.online);
        const cashOrders = rows.reduce((n, r) => n + (r.cash ? r.orders : 0), 0);
        return {
          kioskId: shop.deviceId, kioskName: shop.name, removed: !!shop.deletedAt,
          commissionRate: null, ordersPaid: a.orders, paymentsCount: a.orders,
          cashOrders, gatewayOrders: a.orders - cashOrders,
          cashCollected: a.cash, gatewayCollected: a.online, grossCollected: total,
          byMethod: {}, byService: {},
          commissionAmount: a.commission, shopShare: subMoney(total, a.commission),
          netSettlement: a.balance,
          shopDue: Math.max(0, a.balance), platformDueToShop: Math.max(0, -a.balance),
        };
      })
      // A removed shop shows only in the months it sold something.
      .filter((shop) => !shop.removed || shop.ordersPaid > 0);
    return { month, timezone: 'Asia/Dhaka', currency: 'BDT', ...mergeDayEnd(perKiosk), perKiosk };
  }

  /** Every shop's account; a removed shop stays until it is settled. */
  async all() {
    const [shops, taken, settled] = await Promise.all([
      this.prisma.kiosk.findMany({
        select: { deviceId: true, name: true, commissionRate: true, deletedAt: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.taken(),
      this.prisma.shopSettlement.findMany(),
    ]);
    return shops
      .map((shop) => ({
        kioskId: shop.deviceId, name: shop.name, commissionRate: shop.commissionRate,
        removed: !!shop.deletedAt,
        ...shopAccount(
          taken.filter((r) => r.kioskId === shop.deviceId),
          settled.filter((s) => s.kioskId === shop.deviceId),
        ),
      }))
      .filter((shop) => !shop.removed || shop.balance !== 0);
  }

  settlements(kioskId?: string) {
    return this.prisma.shopSettlement.findMany({
      where: kioskId ? { kioskId } : {}, orderBy: { createdAt: 'desc' }, take: 200,
    });
  }

  /** Write down money that has already changed hands. Nothing is sent. */
  async record(body: any, recordedBy?: string) {
    const amount = money(body?.amount);
    if (!(amount > 0) || amount > 10_000_000) {
      throw new BadRequestException('টাকার পরিমাণ ঠিক করে লিখুন');
    }
    if (!['FROM_SHOP', 'TO_SHOP'].includes(body?.direction)) {
      throw new BadRequestException('কে টাকা দিয়েছে, বেছে নিন');
    }
    if (!['CASH', 'BKASH', 'NAGAD', 'BANK'].includes(body?.method)) {
      throw new BadRequestException('কীভাবে টাকা দেওয়া হয়েছে, বেছে নিন');
    }
    const shop = await this.prisma.kiosk
      .findUnique({ where: { deviceId: String(body?.kioskId ?? '') } });
    if (!shop) throw new NotFoundException('দোকানটি পাওয়া যায়নি');
    const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max) || null;
    return this.prisma.shopSettlement.create({
      data: {
        kioskId: shop.deviceId, direction: body.direction, amount, method: body.method,
        reference: text(body.reference, 100), note: text(body.note, 300),
        recordedBy: recordedBy ?? null,
      },
    });
  }

  /** Is the product working? The last `days` days, platform-wide. */
  async insights(daysRaw?: string) {
    const days = Math.min(365, Math.max(1, Math.floor(Number(daysRaw)) || 30));
    // Whole Dhaka days, so the history page can show exactly these orders.
    const from = dhakaToday(new Date(Date.now() - days * 86_400_000));
    const createdAt = { gte: dhakaDayRange(from).start };
    const paid = { createdAt, paymentStatus: 'COMPLETED' as const };
    const [created, paidOrders, printed, stuck, money_, openIssues, issues, customers, returning, taken] =
      await Promise.all([
        this.prisma.order.count({ where: { createdAt } }),
        this.prisma.order.count({ where: paid }),
        this.prisma.order.count({ where: { ...paid, printStatus: 'COMPLETED' } }),
        this.prisma.order.count({ where: { createdAt, ...stuckOrders() } }),
        this.prisma.order.aggregate({ where: paid, _sum: { paidAmount: true } }),
        this.prisma.orderIssue.count({ where: { status: 'OPEN' } }),
        this.prisma.orderIssue.count({ where: { createdAt } }),
        this.prisma.customer.count({ where: { orders: { some: paid } } }),
        // Paid now, and had also paid on an earlier day.
        this.prisma.$queryRaw<{ n: number }[]>`
          SELECT COUNT(*)::int AS n FROM (
            SELECT o."customerId" FROM "Order" o
            WHERE o."paymentStatus" = 'COMPLETED' AND o."customerId" IS NOT NULL
            GROUP BY 1
            HAVING MAX(o."createdAt") >= ${createdAt.gte}
               AND COUNT(DISTINCT DATE(o."createdAt" + INTERVAL '6 hours')) > 1
          ) c`,
        this.taken(),
      ]);
    return {
      days, from, created, paid: paidOrders, printed, stuck,
      sales: money(money_._sum.paidAmount ?? 0),
      // What the platform itself has earned since the beginning.
      commission: shopAccount(taken, []).commission,
      openIssues, issues, customers, returning: returning[0]?.n ?? 0,
    };
  }
}
