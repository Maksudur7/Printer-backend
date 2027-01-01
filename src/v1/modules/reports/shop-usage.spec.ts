jest.mock('../../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

import { ReportsService } from './reports.service';

const at = (iso: string) => new Date(iso);

function mockPrisma() {
  const groupByCalls: any[] = [];
  const rows: Record<string, any[]> = {
    // keyed by model + whether the query is today-scoped
    'order:all': [
      { kioskId: 'shop-1', serviceType: 'PHOTO_STUDIO', _count: { _all: 10 }, _max: { createdAt: at('2026-12-18T05:00:00Z') } },
      { kioskId: 'shop-1', serviceType: 'GENERAL_PRINT', _count: { _all: 5 }, _max: { createdAt: at('2026-12-17T05:00:00Z') } },
      { kioskId: 'shop-1', serviceType: 'DOCUMENT_SERVICE', _count: { _all: 4 }, _max: { createdAt: at('2026-12-18T06:00:00Z') } },
      { kioskId: 'shop-1', serviceType: 'REPRINT', _count: { _all: 2 }, _max: { createdAt: at('2026-12-18T07:00:00Z') } },
      { kioskId: 'shop-2', serviceType: 'DESIGN_STUDIO', _count: { _all: 3 }, _max: { createdAt: at('2026-12-16T05:00:00Z') } },
    ],
    'order:today': [
      { kioskId: 'shop-1', serviceType: 'PHOTO_STUDIO', _count: { _all: 3 } },
      { kioskId: 'shop-1', serviceType: 'REPRINT', _count: { _all: 1 } },
    ],
    'order:revenue': [
      { kioskId: 'shop-1', _sum: { paidAmount: 450.5 } },
    ],
    'reprintLog:all': [
      { kioskId: 'shop-1', _count: { _all: 2 }, _max: { createdAt: at('2026-12-18T07:00:00Z') } },
    ],
    'reprintLog:today': [{ kioskId: 'shop-1', _count: { _all: 1 } }],
    'documentJob:all': [
      { kioskId: 'shop-1', docType: 'CV_RESUME', _count: { _all: 3 }, _max: { createdAt: at('2026-12-18T06:00:00Z') } },
      { kioskId: 'shop-1', docType: 'LEGAL_DEED', _count: { _all: 1 }, _max: { createdAt: at('2026-12-15T06:00:00Z') } },
      { kioskId: 'shop-1', docType: 'GENERAL_TYPING', _count: { _all: 9 }, _max: { createdAt: at('2026-12-18T08:00:00Z') } },
    ],
    'documentJob:today': [
      { kioskId: 'shop-1', docType: 'CV_RESUME', _count: { _all: 2 } },
      { kioskId: 'shop-1', docType: 'GENERAL_TYPING', _count: { _all: 4 } },
    ],
  };
  const groupBy = (model: string) => async (args: any) => {
    groupByCalls.push({ model, args });
    const kind = args._sum
      ? 'revenue'
      : args.where?.createdAt
        ? 'today'
        : 'all';
    let result = rows[`${model}:${kind}`] || [];
    if (args.where?.kioskId) {
      result = result.filter((r) => r.kioskId === args.where.kioskId);
    }
    return result;
  };
  const prisma: any = {
    kiosk: {
      findMany: async ({ where }: any) =>
        [
          {
            deviceId: 'shop-1',
            name: 'Shop One',
            status: 'ONLINE',
            lastHeartbeat: new Date(), // heard from just now
            softwareVersion: '1.2.0',
            priceOverrides: { bwPrice: 6 },
            paymentMethods: ['CASH', 'BKASH'],
            shopLocked: false,
            lockedFeatures: ['suit'],
            priceEditLocked: true,
            paymentEditLocked: false,
          },
          {
            deviceId: 'shop-2',
            name: 'Shop Two',
            status: 'OFFLINE',
            lastHeartbeat: at('2026-12-10T09:00:00Z'),
            softwareVersion: null,
            priceOverrides: null,
            paymentMethods: null,
            shopLocked: true,
            lockedFeatures: null,
            priceEditLocked: false,
            paymentEditLocked: false,
          },
          {
            deviceId: 'shop-3',
            name: 'Idle Shop',
            status: 'ONLINE',
            lastHeartbeat: at('2026-12-18T09:30:00Z'),
            softwareVersion: '1.2.0',
            priceOverrides: null,
            paymentMethods: null,
          },
        ].filter((k) => !where?.deviceId || k.deviceId === where.deviceId),
    },
    order: { groupBy: groupBy('order') },
    reprintLog: { groupBy: groupBy('reprintLog') },
    documentJob: { groupBy: groupBy('documentJob') },
  };
  return { prisma, groupByCalls };
}

describe('ReportsService.shopUsage (admin monitoring)', () => {
  it('per-shop status/version/orders/revenue + feature usage', async () => {
    const { prisma, groupByCalls } = mockPrisma();
    const svc = new ReportsService(prisma);
    const res: any = await svc.shopUsage();
    expect(res.timezone).toBe('Asia/Dhaka');
    expect(res.shops).toHaveLength(3);

    const shop1 = res.shops.find((s: any) => s.deviceId === 'shop-1');
    expect(shop1).toMatchObject({
      name: 'Shop One',
      status: 'ONLINE',
      softwareVersion: '1.2.0',
      ordersToday: 4,
      totalOrders: 21,
      revenueToday: 450.5,
      paymentMethods: ['CASH', 'BKASH'],
      priceOverrides: { bwPrice: 6 },
    });
    expect(shop1.locks).toEqual({
      shopLocked: false,
      lockedFeatures: ['suit'],
      featureLocks: {
        photo: false,
        upload: false,
        design: false,
        document: false,
        template: false,
        reprint: false,
        suit: true,
      },
      priceEditLocked: true,
      paymentEditLocked: false,
    });
    expect(shop1.features.photo).toEqual({
      count: 10,
      todayCount: 3,
      lastUsedAt: at('2026-12-18T05:00:00Z'),
    });
    // One field contract with the web app (SHOP_FEATURES) plus cvLegal.
    expect(Object.keys(shop1.features).sort()).toEqual(
      ['cvLegal', 'design', 'document', 'photo', 'reprint', 'template', 'upload']);
    expect(shop1.features.upload.count).toBe(5);
    expect(shop1.features.document.count).toBe(4);
    // CV/legal is the CV_RESUME+LEGAL_DEED subset, not GENERAL_TYPING.
    expect(shop1.features.cvLegal).toEqual({
      count: 4,
      todayCount: 2,
      lastUsedAt: at('2026-12-18T06:00:00Z'),
    });
    expect(shop1.features.reprint).toEqual({
      count: 2,
      todayCount: 1,
      lastUsedAt: at('2026-12-18T07:00:00Z'),
    });
    expect(shop1.features.design.count).toBe(0);
    expect(shop1.features.template.lastUsedAt).toBeNull();

    const idle = res.shops.find((s: any) => s.deviceId === 'shop-3');
    expect(idle.totalOrders).toBe(0);
    expect(idle.ordersToday).toBe(0);
    expect(idle.revenueToday).toBe(0);
    expect(idle.features.photo.count).toBe(0);

    // Constant query count: 7 groupBy calls regardless of shop count.
    expect(groupByCalls).toHaveLength(7);
  });

  it('single-shop filter for the detail view', async () => {
    const { prisma } = mockPrisma();
    const svc = new ReportsService(prisma);
    const res: any = await svc.shopUsage('shop-2');
    expect(res.shops).toHaveLength(1);
    expect(res.shops[0]).toMatchObject({
      deviceId: 'shop-2',
      totalOrders: 3,
      ordersToday: 0,
    });
    expect(res.shops[0].features.design.count).toBe(3);
    expect(res.shops[0].locks.shopLocked).toBe(true);
  });
});
