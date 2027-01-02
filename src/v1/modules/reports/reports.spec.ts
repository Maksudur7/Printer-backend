jest.mock('../../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

import {
  dhakaDayRange,
  estimateWaitMinutes,
  mergeDayEnd,
  summarizeDayEnd,
} from './reports.util';
import { ReportsService } from './reports.service';

describe('day-end math', () => {
  it('Dhaka day range is UTC+6', () => {
    const { start, end } = dhakaDayRange('2026-12-18');
    expect(start.toISOString()).toBe('2026-12-17T18:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-18T18:00:00.000Z');
    expect(() => dhakaDayRange('2026-02-30')).toThrow();
    expect(() => dhakaDayRange('18/12/2026')).toThrow();
  });

  it('cash/gateway/commission/shopDue settlement', () => {
    // Gross 1000 (cash 600 + gateway 400), 15% commission = 150.
    // Platform already holds 400 gateway, so platform owes shop 250.
    const s = summarizeDayEnd(
      [
        {
          amount: 600,
          method: 'CASH',
          orderId: 'o1',
          kioskId: 'k1',
          serviceType: 'PHOTO_STUDIO',
        },
        {
          amount: 400,
          method: 'BKASH',
          orderId: 'o2',
          kioskId: 'k1',
          serviceType: 'GENERAL_PRINT',
        },
      ],
      15,
      'k1',
    );
    expect(s.cashCollected).toBe(600);
    expect(s.gatewayCollected).toBe(400);
    expect(s.grossCollected).toBe(1000);
    expect(s.commissionAmount).toBe(150);
    expect(s.shopShare).toBe(850);
    expect(s.shopDue).toBe(0);
    expect(s.platformDueToShop).toBe(250);
    expect(s.ordersPaid).toBe(2);
    expect([s.cashOrders, s.gatewayOrders]).toEqual([1, 1]);

    // All cash: shop owes the full commission.
    const cashOnly = summarizeDayEnd(
      [{ amount: 1000, method: 'CASH', orderId: 'o1', kioskId: 'k1' }],
      15,
      'k1',
    );
    expect(cashOnly.shopDue).toBe(150);
    expect(cashOnly.platformDueToShop).toBe(0);

    // A free shop owes nothing, and 0 is not read as "not set".
    const free = summarizeDayEnd(
      [{ amount: 1000, method: 'CASH', orderId: 'o1', kioskId: 'k1' }],
      0,
      'k1',
    );
    expect([free.commissionRate, free.commissionAmount, free.shopDue]).toEqual([0, 0, 0]);
  });

  it('merge keeps per-kiosk commission rates', () => {
    const a = summarizeDayEnd(
      [{ amount: 1000, method: 'CASH', orderId: 'o1', kioskId: 'k1' }],
      10,
      'k1',
    );
    const b = summarizeDayEnd(
      [{ amount: 1000, method: 'CASH', orderId: 'o2', kioskId: 'k2' }],
      20,
      'k2',
    );
    const t = mergeDayEnd([a, b]);
    expect(t.commissionAmount).toBe(300);
    expect(t.cashOrders).toBe(2);
    expect(t.shopDue).toBe(300);
    expect(t.commissionRate).toBeNull();
  });

  it('queue estimate heuristic', () => {
    expect(estimateWaitMinutes(0, 0)).toBe(1);
    expect(estimateWaitMinutes(2, 8)).toBe(4); // 2 jobs + 8 pages*15s
  });
});

describe('ReportsService scoping + history + queue', () => {
  function mockPrisma() {
    return {
      kiosk: {
        findMany: async ({ where }: any) =>
          [{ deviceId: 'shop-1', name: 'Shop 1', commissionRate: 15 }].filter(
            (k) => !where?.deviceId || k.deviceId === where.deviceId,
          ),
        findUnique: async ({ where }: any) =>
          where.deviceId === 'shop-1'
            ? { id: 'uuid-1', deviceId: 'shop-1', commissionRate: 15 }
            : null,
      },
      payment: {
        findMany: async () => [
          {
            amount: 100,
            method: 'CASH',
            orderId: 'o1',
            transactionId: 'CASH-CONFIRMED-1',
            order: { kioskId: 'shop-1', serviceType: 'PHOTO_STUDIO', paymentStatus: 'COMPLETED' },
          },
          // Unpaid gateway init row: must not count as revenue.
          {
            amount: 500,
            method: 'BKASH',
            orderId: 'o-unpaid',
            transactionId: 'bk-init',
            order: { kioskId: 'shop-1', serviceType: 'GENERAL_PRINT', paymentStatus: 'PENDING' },
          },
          // Duplicate init row for the same settled order: count once.
          {
            amount: 100,
            method: 'CASH',
            orderId: 'o1',
            transactionId: 'CASH-INTENT-o1',
            order: { kioskId: 'shop-1', serviceType: 'PHOTO_STUDIO', paymentStatus: 'COMPLETED' },
          },
        ],
      },
      order: {
        findMany: async (args: any) => {
          if (args.select?.printStatus) return [{ kioskId: 'shop-1' }];
          if (args.where?.printStatus) {
            return [
              { id: 'o1', pageCount: 2, copyCount: 1, createdAt: new Date() },
              { id: 'o2', pageCount: 1, copyCount: 1, createdAt: new Date() },
            ];
          }
          return [
            {
              id: 'o1',
              orderNumber: 7,
              serviceType: 'PHOTO_STUDIO',
              kioskId: 'shop-1',
              totalAmount: 100,
              paidAmount: 100,
              paymentStatus: 'COMPLETED',
              printStatus: 'QUEUED',
              pageCount: 1,
              copyCount: 1,
              paperSize: '4R',
              isColor: true,
              userPhone: null,
              createdAt: new Date(),
              customer: { name: 'A', phone: '01712345678' },
              photoJob: { token: 'PH-20261218-ABCD', status: 'READY' },
              designJob: null,
              documentJob: null,
              templateJob: null,
            },
          ];
        },
        count: async () => 1,
        findUnique: async ({ where }: any) =>
          where.id === 'o2'
            ? {
                id: 'o2',
                kioskId: 'shop-1',
                paymentStatus: 'COMPLETED',
                printStatus: 'QUEUED',
              }
            : null,
      },
      photoJob: {
        findUnique: async () => ({ orderId: 'o1' }),
      },
    } as any;
  }

  it('day-end for own kiosk; kiosk cannot read another shop', async () => {
    const svc = new ReportsService(mockPrisma());
    const req = { kiosk: { deviceId: 'shop-1', id: 'uuid-1' } };
    const report = await svc.dayEnd(req, '2026-12-18', 'shop-1');
    expect(report.grossCollected).toBe(100);
    expect(report.commissionRate).toBe(15);
    expect(report.shopDue).toBe(15);
    expect(report.perKiosk).toHaveLength(1);
    await expect(
      svc.dayEnd(req, '2026-12-18', 'other-shop'),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('job history by token returns unified row', async () => {
    const svc = new ReportsService(mockPrisma());
    const req = { user: { role: 'ADMIN' } };
    const history = await svc.jobHistory(req, { token: 'PH-20261218-ABCD' });
    expect(history.total).toBe(1);
    expect(history.data[0]).toMatchObject({
      orderId: 'o1',
      token: 'PH-20261218-ABCD',
      phone: '01712345678',
    });
  });

  it('queue position + estimate', async () => {
    const svc = new ReportsService(mockPrisma());
    const q = await svc.queueEstimate('o2');
    expect(q.position).toBe(2);
    expect(q.jobsAhead).toBe(1);
    expect(q.estMinutes).toBe(2); // 1 job + 2 pages
    await expect(svc.queueEstimate('missing')).rejects.toBeTruthy();
  });
});
