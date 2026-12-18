import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { normalizeBdPhoneNumber } from '../../common/utils/phone.util';
import {
  DayEndPayment,
  dhakaDayRange,
  dhakaToday,
  estimateWaitMinutes,
  mergeDayEnd,
  summarizeDayEnd,
} from './reports.util';

/**
 * Day-end report, shop job-history search and queue estimate.
 * Auth (controller): admin JWT (any kiosk, or all) OR kiosk secret
 * (own kiosk only — enforced here from req.kiosk, never from query).
 */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private get db(): any {
    return this.prisma as any;
  }

  /** Resolve the effective kiosk filter, enforcing kiosk scoping.
   *  Accepts deviceId or kiosk uuid; returns deviceId (orders store it). */
  private async scopeKiosk(
    req: any,
    requested?: string,
  ): Promise<string | undefined> {
    if (req?.kiosk?.deviceId) {
      if (
        requested &&
        requested !== req.kiosk.deviceId &&
        requested !== req.kiosk.id
      ) {
        throw new ForbiddenException('Kiosk can only access its own data');
      }
      return req.kiosk.deviceId;
    }
    if (!requested) return undefined; // admin, all kiosks
    const kiosk =
      (await this.db.kiosk.findUnique({ where: { deviceId: requested } })) ||
      (await this.db.kiosk
        .findUnique({ where: { id: requested } })
        .catch(() => null));
    if (!kiosk) throw new NotFoundException(`Kiosk "${requested}" not found`);
    return kiosk.deviceId;
  }

  /**
   * GET /v1/reports/day-end?date=YYYY-MM-DD&kioskId=<deviceId>
   * Money is counted by payment time in Asia/Dhaka. shopDue is what
   * the shop pays the platform at day end (commission minus gateway
   * money the platform already holds); see reports.util.
   */
  async dayEnd(req: any, dateRaw?: string, kioskIdRaw?: string) {
    const date = dateRaw?.trim() || dhakaToday();
    let range;
    try {
      range = dhakaDayRange(date);
    } catch (err: any) {
      throw new BadRequestException(err.message);
    }
    const kioskId = await this.scopeKiosk(req, kioskIdRaw?.trim() || undefined);

    const kiosks = await this.db.kiosk.findMany({
      where: kioskId ? { deviceId: kioskId } : {},
      select: { deviceId: true, name: true, commissionRate: true },
    });
    const payments = await this.db.payment.findMany({
      where: {
        createdAt: { gte: range.start, lt: range.end },
        ...(kioskId ? { order: { kioskId } } : {}),
      },
      include: { order: { select: { kioskId: true, serviceType: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const ordersCreated = await this.db.order.findMany({
      where: {
        createdAt: { gte: range.start, lt: range.end },
        ...(kioskId ? { kioskId } : {}),
      },
      select: { kioskId: true, serviceType: true, printStatus: true },
    });

    const byKioskPayments = new Map<string, DayEndPayment[]>();
    for (const p of payments) {
      const key = p.order?.kioskId || 'unknown';
      const list = byKioskPayments.get(key) || [];
      list.push({
        amount: p.amount,
        method: p.method,
        orderId: p.orderId,
        kioskId: key,
        serviceType: p.order?.serviceType,
      });
      byKioskPayments.set(key, list);
    }
    const rateOf = (deviceId: string) => {
      const k = kiosks.find((x: any) => x.deviceId === deviceId);
      const rate = Number(k?.commissionRate);
      return Number.isFinite(rate) && rate >= 0 && rate <= 100 ? rate : 15;
    };
    // Include kiosks with zero payments so the shop desk sees its row.
    const deviceIds = new Set<string>([
      ...kiosks.map((k: any) => k.deviceId),
      ...byKioskPayments.keys(),
    ]);
    const perKiosk = [...deviceIds].map((deviceId) => ({
      ...summarizeDayEnd(
        byKioskPayments.get(deviceId) || [],
        rateOf(deviceId),
        deviceId,
      ),
      kioskName: kiosks.find((k: any) => k.deviceId === deviceId)?.name ?? null,
      ordersCreated: ordersCreated.filter((o: any) => o.kioskId === deviceId)
        .length,
    }));
    const totals = mergeDayEnd(perKiosk);
    return {
      date,
      timezone: 'Asia/Dhaka',
      currency: 'BDT',
      kioskId: kioskId ?? null,
      ordersCreated: ordersCreated.length,
      ...totals,
      perKiosk,
    };
  }

  /**
   * GET /v1/jobs/history?token=&phone=&date=&from=&to=&kioskId=&page=&limit=
   * Unified order history for the shop desk (admin/kiosk scoped).
   */
  async jobHistory(req: any, query: Record<string, string | undefined>) {
    const kioskId = await this.scopeKiosk(
      req,
      query.kioskId?.trim() || undefined,
    );
    const page = Math.max(1, Math.floor(Number(query.page)) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Math.floor(Number(query.limit)) || 20),
    );
    const where: any = {};
    if (kioskId) where.kioskId = kioskId;
    if (query.serviceType) where.serviceType = query.serviceType;

    // Date filters are Asia/Dhaka calendar days, inclusive.
    try {
      if (query.date) {
        const { start, end } = dhakaDayRange(query.date);
        where.createdAt = { gte: start, lt: end };
      } else if (query.from || query.to) {
        where.createdAt = {};
        if (query.from) where.createdAt.gte = dhakaDayRange(query.from).start;
        if (query.to) where.createdAt.lt = dhakaDayRange(query.to).end;
      }
    } catch (err: any) {
      throw new BadRequestException(err.message);
    }

    if (query.token?.trim()) {
      const token = query.token.trim().toUpperCase();
      let orderId: string | null = null;
      for (const model of [
        'photoJob',
        'designJob',
        'documentJob',
        'templateJob',
      ]) {
        const job = await this.db[model]
          ?.findUnique({ where: { token }, select: { orderId: true } })
          .catch(() => null);
        if (job?.orderId) {
          orderId = job.orderId;
          break;
        }
      }
      // Unknown token = empty history page, not an error.
      where.id = orderId ?? '__no_such_order__';
    }

    if (query.phone?.trim()) {
      let phone = query.phone.trim();
      try {
        phone = normalizeBdPhoneNumber(phone);
      } catch {
        /* partial search */
      }
      where.OR = [
        { customer: { phone } },
        { userPhone: { contains: phone.replace(/\D/g, '') || phone } },
      ];
    }

    const [total, orders] = await Promise.all([
      this.db.order.count({ where }),
      this.db.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          customer: { select: { name: true, phone: true } },
          photoJob: { select: { token: true, status: true } },
          designJob: { select: { token: true, status: true } },
          documentJob: { select: { token: true, status: true } },
          templateJob: { select: { token: true, status: true } },
        },
      }),
    ]);
    const data = orders.map((o: any) => {
      const job = o.photoJob || o.designJob || o.documentJob || o.templateJob;
      return {
        orderId: o.id,
        orderNumber: o.orderNumber,
        token: job?.token ?? null,
        jobStatus: job?.status ?? null,
        serviceType: o.serviceType,
        kioskId: o.kioskId,
        customerName: o.customer?.name ?? null,
        phone: o.customer?.phone ?? o.userPhone ?? null,
        totalAmount: o.totalAmount,
        paidAmount: o.paidAmount,
        paymentStatus: o.paymentStatus,
        printStatus: o.printStatus,
        pageCount: o.pageCount,
        copyCount: o.copyCount,
        paperSize: o.paperSize,
        isColor: o.isColor,
        createdAt: o.createdAt,
      };
    });
    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /**
   * GET /v1/jobs/queue/:orderId — customer-facing estimate.
   * position is 1-based among paid QUEUED/PRINTING orders at the same
   * kiosk (null until paid+queued); estMinutes uses the documented
   * heuristic in reports.util.
   */
  async queueEstimate(orderId: string) {
    const order = await this.db.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException(`Order ${orderId} not found`);
    const queued = await this.db.order.findMany({
      where: {
        kioskId: order.kioskId,
        paymentStatus: 'COMPLETED',
        printStatus: { in: ['QUEUED', 'PRINTING'] },
      },
      select: { id: true, pageCount: true, copyCount: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const pages = (o: any) =>
      Math.max(1, o.pageCount || 1) * Math.max(1, o.copyCount || 1);
    const idx = queued.findIndex((o: any) => o.id === order.id);
    const ahead = idx >= 0 ? queued.slice(0, idx) : queued;
    const pagesAhead = ahead.reduce((a: number, o: any) => a + pages(o), 0);
    const done = order.printStatus === 'COMPLETED';
    return {
      orderId: order.id,
      kioskId: order.kioskId,
      paymentStatus: order.paymentStatus,
      printStatus: order.printStatus,
      queueLength: queued.length,
      position: idx >= 0 ? idx + 1 : null,
      jobsAhead: done ? 0 : ahead.length,
      estMinutes: done ? 0 : estimateWaitMinutes(ahead.length, pagesAhead),
    };
  }
}
