import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrintStatus } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { normalizeBdPhoneNumber } from '../../common/utils/phone.util';
import {
  DayEndPayment,
  dhakaDayRange,
  dhakaToday,
  estimateWaitMinutes,
  mergeDayEnd,
  round2,
  stuckOrders,
  summarizeDayEnd,
} from './reports.util';
import {
  liveStatus,
  parsePaymentMethods,
  parsePriceOverrides,
  parseShopLocks,
} from '../config/shop-config';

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
   * Money is counted by settlement time (settledAt) in Asia/Dhaka. shopDue is what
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
      select: { deviceId: true, name: true, commissionRate: true, deletedAt: true },
    });
    const rawPayments = await this.db.payment.findMany({
      where: {
        // Settlement day, not init day: a gateway session created
        // before midnight but paid after counts on the paid day.
        // Legacy rows backfilled without settledAt fall back to
        // createdAt. Only SETTLED money counts — INITIATED gateway
        // sessions / cash intents are not revenue.
        status: 'SETTLED',
        OR: [
          { settledAt: { gte: range.start, lt: range.end } },
          {
            settledAt: null,
            createdAt: { gte: range.start, lt: range.end },
          },
        ],
        amount: { gt: 0 },
        order: {
          paymentStatus: 'COMPLETED',
          ...(kioskId ? { kioskId } : {}),
        },
      },
      include: {
        order: {
          select: { kioskId: true, serviceType: true, paymentStatus: true, paidAmount: true },
        },
      },
      orderBy: { settledAt: 'asc' },
    });
    // One settled row per order (belt-and-braces for legacy rows): repeated init attempts create several
    // Payment rows for the same order; counting all of them would
    // double-count revenue. (No partial-payment flow exists yet; if
    // one is added this must sum by payment state instead.)
    const seenOrders = new Set<string>();
    const payments = (rawPayments || []).filter((p: any) => {
      if (!(Number(p.amount) > 0)) return false;
      if (String(p.transactionId || '').startsWith('CASH-INTENT-')) return false;
      if (p.order?.paymentStatus && p.order.paymentStatus !== 'COMPLETED') return false;
      if (seenOrders.has(p.orderId)) return false;
      seenOrders.add(p.orderId);
      return true;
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
        // A part refund lowers paidAmount and leaves the payment as it was.
        amount: Number(p.order?.paidAmount) > 0 ? p.order.paidAmount : p.amount,
        method: p.method,
        orderId: p.orderId,
        kioskId: key,
        serviceType: p.order?.serviceType,
        commissionRate: p.commissionRate,
      });
      byKioskPayments.set(key, list);
    }
    const rateOf = (deviceId: string) => {
      const k = kiosks.find((x: any) => x.deviceId === deviceId);
      const rate = round2(k?.commissionRate ?? 15);
      return rate >= 0 && rate <= 100 ? rate : 15;
    };
    // Include kiosks with zero payments so the shop desk sees its row.
    // A removed shop appears only on days it has money or orders.
    const deviceIds = new Set<string>([
      ...kiosks
        .filter((k: any) => kioskId || !k.deletedAt)
        .map((k: any) => k.deviceId),
      ...ordersCreated.map((o: any) => o.kioskId),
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
      ordersCreated: ordersCreated.length,
      ...totals,
      kioskId: kioskId ?? null,
      perKiosk,
    };
  }

  /**
   * GET /v1/jobs/history?token=&phone=&fileName=&status=&date=&from=&to=&kioskId=&page=&limit=
   * status is a print status, or STUCK: paid but not printed.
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
    const fileName = query.fileName?.trim();
    if (fileName) where.fileName = { contains: fileName, mode: 'insensitive' };
    if (query.status === 'STUCK') {
      where.AND = [stuckOrders()];
    } else if (query.status) {
      if (!Object.values<string>(PrintStatus).includes(query.status)) throw new BadRequestException('Unknown status');
      where.printStatus = query.status;
    }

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

    // The same box takes the short order number printed for the customer.
    const orderNumber = /^#?(\d{1,9})$/.exec(query.token?.trim() ?? '')?.[1];
    if (orderNumber) {
      where.orderNumber = Number(orderNumber);
    } else if (query.token?.trim()) {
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
          kiosk: { select: { name: true, contactPhone: true } },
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
        kioskName: o.kiosk?.name ?? null,
        kioskPhone: o.kiosk?.contactPhone ?? null,
        fileName: o.fileName ?? null,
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
   * GET /v1/reports/shop-usage (admin only) — monitoring view: which
   * shops are alive, on which agent version, and which features each
   * shop actually uses. Read-only aggregates via groupBy (constant
   * query count regardless of shop count; no per-kiosk N+1).
   *
   * Per shop: deviceId, name, status, lastHeartbeat, softwareVersion,
   * ordersToday, totalOrders, revenueToday, features{...} where each
   * feature is { count, todayCount, lastUsedAt }:
   *   photo         PHOTO_STUDIO orders
   *   upload        GENERAL_PRINT (upload-print) orders
   *   design        DESIGN_STUDIO orders
   *   template      TEMPLATE_STUDIO orders
   *   document      DOCUMENT_SERVICE orders
   *   cvLegal       DocumentJobs with docType CV_RESUME / BIODATA /
   *                 LEGAL_DEED / AFFIDAVIT (subset of document)
   *   reprint       ReprintLog rows (reprint orders also count in
   *                 totalOrders/ordersToday)
   * "Today" is the Asia/Dhaka calendar day. revenueToday sums
   * paidAmount of today's orders already COMPLETED (payment-time
   * settlement detail lives in the day-end report).
   */
  async shopUsage(deviceId?: string) {
    const onlyShop = deviceId ? { kioskId: deviceId } : {};
    const date = dhakaToday();
    const { start, end } = dhakaDayRange(date);
    const today = { createdAt: { gte: start, lt: end } };
    const group = (model: string, args: any) =>
      (this.db[model]?.groupBy
        ? this.db[model].groupBy(args)
        : Promise.resolve([])
      ).catch(() => []);

    const [
      kiosks,
      ordersByService,
      ordersTodayByService,
      revenueTodayRows,
      reprints,
      reprintsToday,
      docJobs,
      docJobsToday,
    ] = await Promise.all([
      this.db.kiosk.findMany({
        where: deviceId ? { deviceId } : { deletedAt: null },
        select: {
          deviceId: true,
          name: true,
          status: true,
          lastHeartbeat: true,
          softwareVersion: true,
          priceOverrides: true,
          paymentMethods: true,
          shopLocked: true,
          lockedFeatures: true,
          priceEditLocked: true,
          paymentEditLocked: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      group('order', {
        by: ['kioskId', 'serviceType'],
        where: onlyShop,
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      group('order', {
        by: ['kioskId', 'serviceType'],
        where: { ...today, ...onlyShop },
        _count: { _all: true },
      }),
      group('order', {
        by: ['kioskId'],
        where: { ...today, ...onlyShop, paymentStatus: 'COMPLETED' },
        _sum: { paidAmount: true },
      }),
      group('reprintLog', {
        by: ['kioskId'],
        where: onlyShop,
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      group('reprintLog', {
        by: ['kioskId'],
        where: { ...today, ...onlyShop },
        _count: { _all: true },
      }),
      group('documentJob', {
        by: ['kioskId', 'docType'],
        where: onlyShop,
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      group('documentJob', {
        by: ['kioskId', 'docType'],
        where: { ...today, ...onlyShop },
        _count: { _all: true },
      }),
    ]);

    const FEATURE_BY_SERVICE: Record<string, string> = {
      PHOTO_STUDIO: 'photo',
      GENERAL_PRINT: 'upload',
      DESIGN_STUDIO: 'design',
      TEMPLATE_STUDIO: 'template',
      DOCUMENT_SERVICE: 'document',
    };
    const CV_LEGAL_TYPES = new Set([
      'CV_RESUME',
      'BIODATA',
      'LEGAL_DEED',
      'AFFIDAVIT',
    ]);
    const emptyFeature = () => ({
      count: 0,
      todayCount: 0,
      lastUsedAt: null as Date | string | null,
    });
    const shops = new Map<string, any>();
    for (const k of kiosks) {
      const overrides = parsePriceOverrides(k.priceOverrides);
      shops.set(k.deviceId, {
        deviceId: k.deviceId,
        name: k.name ?? null,
        status: liveStatus(k),
        lastHeartbeat: k.lastHeartbeat ?? null,
        softwareVersion: k.softwareVersion ?? null,
        priceOverrides: Object.keys(overrides).length ? overrides : null,
        paymentMethods: parsePaymentMethods(k.paymentMethods),
        locks: parseShopLocks(k),
        ordersToday: 0,
        totalOrders: 0,
        revenueToday: 0,
        features: {
          photo: emptyFeature(),
          upload: emptyFeature(),
          design: emptyFeature(),
          template: emptyFeature(),
          document: emptyFeature(),
          cvLegal: emptyFeature(),
          reprint: emptyFeature(),
        },
      });
    }
    // Orders for a kiosk row that no longer exists still surface
    // (deviceId only) instead of silently vanishing from totals.
    const shopOf = (deviceId: string) => {
      if (!shops.has(deviceId)) {
        shops.set(deviceId, {
          deviceId,
          name: null,
          status: null,
          lastHeartbeat: null,
          softwareVersion: null,
          priceOverrides: null,
          paymentMethods: parsePaymentMethods(null),
          locks: parseShopLocks(null),
          ordersToday: 0,
          totalOrders: 0,
          revenueToday: 0,
          features: {
            photo: emptyFeature(),
            upload: emptyFeature(),
            design: emptyFeature(),
            template: emptyFeature(),
            document: emptyFeature(),
            cvLegal: emptyFeature(),
            reprint: emptyFeature(),
          },
        });
      }
      return shops.get(deviceId);
    };
    const bumpLastUsed = (feature: any, at: any) => {
      if (!at) return;
      if (
        !feature.lastUsedAt ||
        new Date(at).getTime() > new Date(feature.lastUsedAt).getTime()
      ) {
        feature.lastUsedAt = at;
      }
    };

    for (const row of ordersByService) {
      const shop = shopOf(row.kioskId);
      const count = row._count?._all ?? 0;
      shop.totalOrders += count;
      const feature = FEATURE_BY_SERVICE[row.serviceType];
      if (feature) {
        shop.features[feature].count += count;
        bumpLastUsed(shop.features[feature], row._max?.createdAt);
      }
    }
    for (const row of ordersTodayByService) {
      const shop = shopOf(row.kioskId);
      const count = row._count?._all ?? 0;
      shop.ordersToday += count;
      const feature = FEATURE_BY_SERVICE[row.serviceType];
      if (feature) shop.features[feature].todayCount += count;
    }
    for (const row of revenueTodayRows) {
      shopOf(row.kioskId).revenueToday = round2(row._sum?.paidAmount ?? 0);
    }
    for (const row of reprints) {
      const feature = shopOf(row.kioskId).features.reprint;
      feature.count += row._count?._all ?? 0;
      bumpLastUsed(feature, row._max?.createdAt);
    }
    for (const row of reprintsToday) {
      shopOf(row.kioskId).features.reprint.todayCount +=
        row._count?._all ?? 0;
    }
    for (const row of docJobs) {
      if (!CV_LEGAL_TYPES.has(row.docType)) continue;
      const feature = shopOf(row.kioskId).features.cvLegal;
      feature.count += row._count?._all ?? 0;
      bumpLastUsed(feature, row._max?.createdAt);
    }
    for (const row of docJobsToday) {
      if (!CV_LEGAL_TYPES.has(row.docType)) continue;
      shopOf(row.kioskId).features.cvLegal.todayCount +=
        row._count?._all ?? 0;
    }

    return {
      date,
      timezone: 'Asia/Dhaka',
      currency: 'BDT',
      generatedAt: new Date(),
      shops: [...shops.values()],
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
