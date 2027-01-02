import { liveStatus } from '../config/shop-config';
import { publicKiosk } from '../kiosk/kiosk.service';
import { ReportsService } from './reports.service';
import { dhakaMonthRange, mergeDayEnd, summarizeDayEnd } from './reports.util';
import { ShopAccountsService } from './shop-accounts.service';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);

describe('a shop that went quiet is shown as off', () => {
  it('trusts what the shop last said only while it is heard from', () => {
    expect(liveStatus({ status: 'ONLINE', lastHeartbeat: ago(1) })).toBe('ONLINE');
    expect(liveStatus({ status: 'OUT_OF_PAPER', lastHeartbeat: ago(1) })).toBe('OUT_OF_PAPER');
    expect(liveStatus({ status: 'ONLINE', lastHeartbeat: ago(4) })).toBe('OFFLINE');
    expect(liveStatus({ status: 'OUT_OF_PAPER', lastHeartbeat: ago(4) })).toBe('OFFLINE');
    expect(liveStatus({ status: 'ONLINE', lastHeartbeat: null })).toBe('OFFLINE');
  });

  it('keeps a pause the admin set', () => {
    expect(liveStatus({ status: 'MAINTENANCE', lastHeartbeat: ago(60) })).toBe('MAINTENANCE');
    expect(liveStatus({ status: 'OFFLINE', lastHeartbeat: ago(0) })).toBe('OFFLINE');
  });

  it('reaches every view of a shop', () => {
    expect(publicKiosk({ status: 'ONLINE', lastHeartbeat: ago(10) })).toMatchObject({ status: 'OFFLINE' });
  });
});

describe('the day report after a part refund', () => {
  const report = (paidAmount: number | undefined) => new ReportsService({
    kiosk: { findMany: async () => [{ deviceId: 'S', name: 'S', commissionRate: 15 }] },
    payment: { findMany: async () => [{
      amount: 150, method: 'CASH', orderId: 'o', transactionId: 't', commissionRate: 15,
      order: { kioskId: 'S', paymentStatus: 'COMPLETED', paidAmount },
    }] },
    order: { findMany: async () => [] },
  } as any).dayEnd({ user: {} }, '2027-01-01');

  it('counts only what was kept', async () => {
    expect(await report(100)).toMatchObject({ grossCollected: 100, commissionAmount: 15, shopDue: 15 });
  });
  it('uses the payment for old orders without a paid amount', async () => {
    expect(await report(undefined)).toMatchObject({ grossCollected: 150 });
  });
  it('does not cancel one shop\'s debt with another\'s', () => {
    const day = (id: string, method: string) =>
      summarizeDayEnd([{ amount: 100, method, orderId: id, kioskId: id }], 10, id);
    expect(mergeDayEnd([day('a', 'CASH'), day('b', 'BKASH')])).toMatchObject({ shopDue: 10, platformDueToShop: 90 });
  });
});

describe('the month report', () => {
  it('a month is a Dhaka month', () => {
    const { start, end } = dhakaMonthRange('2026-12');
    expect([start.toISOString(), end.toISOString()]).toEqual(['2026-11-30T18:00:00.000Z', '2026-12-31T18:00:00.000Z']);
    for (const bad of ['2026-13', '2026-00', '2026-1', 'x']) expect(() => dhakaMonthRange(bad)).toThrow();
  });

  it('gives each shop and the total', async () => {
    const svc = new ShopAccountsService({
      kiosk: { findMany: async () => [
        { deviceId: 'A', name: 'A', deletedAt: null }, { deviceId: 'B', name: 'B', deletedAt: null },
        { deviceId: 'GONE', name: 'Gone', deletedAt: new Date() }] },
      $queryRaw: async () => [
        { kioskId: 'A', cash: true, rate: 15, amount: 200, orders: 4 },
        { kioskId: 'A', cash: false, rate: 10, amount: 100, orders: 1 }],
    } as any);
    const r = await svc.month('2026-12');
    expect(r.perKiosk.map((s) => s.kioskName)).toEqual(['A', 'B']);
    expect(r.perKiosk[0]).toMatchObject({ grossCollected: 300, commissionAmount: 40, platformDueToShop: 60, shopDue: 0 });
    expect(r).toMatchObject({ month: '2026-12', ordersPaid: 5, grossCollected: 300, commissionAmount: 40 });
    // Every number is a number: a missing field would add up to NaN.
    const numbers = [r, ...r.perKiosk].flatMap((x) => Object.values(x)).filter((v) => typeof v === 'number');
    expect(numbers.every(Number.isFinite)).toBe(true);
    expect(r.cashOrders + r.gatewayOrders).toBe(r.ordersPaid);
    await expect(svc.month('13/2026')).rejects.toMatchObject({ status: 400 });
  });
});

describe('finding orders', () => {
  const ask = async (query: Record<string, string>) => {
    let where: any;
    const svc = new ReportsService({
      kiosk: { findUnique: async () => ({ deviceId: 'S' }) },
      order: {
        count: async () => 0,
        findMany: async (args: any) => { where = args.where; return []; },
      },
    } as any);
    await svc.jobHistory({ user: {} }, query);
    return where;
  };

  it('by shop, days and state together with a phone number', async () => {
    const where = await ask({ kioskId: 'S', from: '2027-01-01', to: '2027-01-02', status: 'STUCK', phone: '01712345678' });
    expect(where.kioskId).toBe('S');
    expect(where.createdAt).toEqual({ gte: new Date('2026-12-31T18:00:00Z'), lt: new Date('2027-01-02T18:00:00Z') });
    expect(where.OR).toHaveLength(2);
    expect(where.AND[0]).toMatchObject({ paymentStatus: 'COMPLETED' });
    expect(where.AND[0].OR).toHaveLength(2);
  });
  it('by print status or file name, and refuses a made-up status', async () => {
    expect(await ask({ status: 'FAILED' })).toMatchObject({ printStatus: 'FAILED' });
    expect((await ask({ fileName: 'cv' })).fileName).toMatchObject({ contains: 'cv' });
    await expect(ask({ status: 'toString' })).rejects.toMatchObject({ status: 400 });
  });
});
