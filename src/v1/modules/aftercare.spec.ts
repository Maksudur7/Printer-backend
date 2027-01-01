// Shop accounts, customer problem reports, texts and shop requests.
jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  KioskStatus: {},
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE' },
}));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));

import { sendSms, smsConfigured } from '../shared/sms/sms';
import { IssuesService } from './issues/issues.service';
import { PrintGateway } from './print-gateway/print.gateway';
import { summarizeDayEnd } from './reports/reports.util';
import { ShopAccountsService, shopAccount } from './reports/shop-accounts.service';
import { ShopLeadsService } from './shop-leads/shop-leads.module';

const OLD_ENV = { ...process.env };
afterEach(() => { process.env = { ...OLD_ENV }; jest.restoreAllMocks(); });

describe('shop account', () => {
  const taken = [
    { kioskId: 'K', cash: true, rate: 15, amount: 1000, orders: 10 },
    { kioskId: 'K', cash: false, rate: 10, amount: 500, orders: 4 },
  ];

  it('shop owes commission on everything, less the online money we hold', () => {
    // 150 + 50 commission, we already hold 500 of the shop's sales
    expect(shopAccount(taken, [])).toMatchObject({
      cash: 1000, online: 500, commission: 200, orders: 14, balance: -300,
    });
  });

  it('paying the balance brings it to zero, either way round', () => {
    expect(shopAccount(taken, [{ kioskId: 'K', direction: 'TO_SHOP', amount: 300 }]).balance).toBe(0);
    expect(shopAccount([taken[0]], [{ kioskId: 'K', direction: 'FROM_SHOP', amount: 150 }]).balance).toBe(0);
  });

  it('changing the rate later does not rewrite an old day', () => {
    const paid = { amount: 100, method: 'CASH', kioskId: 'K' };
    const day = summarizeDayEnd([
      { ...paid, orderId: 'a', commissionRate: 15 },
      { ...paid, orderId: 'b', commissionRate: null }, // before rates were kept
    ], 20, 'K');
    expect(day.commissionAmount).toBe(35);
  });

  it('refuses a settlement without a real amount, side or shop', async () => {
    const db: any = {
      kiosk: { findUnique: jest.fn(async () => null) },
      shopSettlement: { create: jest.fn() },
    };
    const svc = new ShopAccountsService(db);
    const good = { kioskId: 'K', direction: 'FROM_SHOP', amount: 10, method: 'CASH' };
    for (const bad of [{ ...good, amount: -5 }, { ...good, amount: 'x' },
      { ...good, direction: 'ME' }, { ...good, method: 'GOLD' }, good]) {
      await expect(svc.record(bad)).rejects.toThrow();
    }
    expect(db.shopSettlement.create).not.toHaveBeenCalled();
  });
});

describe('customer problem reports', () => {
  const make = (order: any, issue: any = null) => {
    const db: any = {
      order: { findUnique: jest.fn(async () => order) },
      orderIssue: {
        findUnique: jest.fn(async () => issue),
        upsert: jest.fn(async ({ create }: any) => create),
        update: jest.fn(async ({ data }: any) => data),
      },
    };
    return { svc: new IssuesService(db), db };
  };
  const paid = { kioskId: 'K1', paymentStatus: 'COMPLETED' };

  it('takes a known reason on a paid order and never touches the order', async () => {
    const { svc, db } = make(paid);
    const res = await svc.report('o1', { reason: 'BAD_QUALITY', note: ' ঝাপসা ' });
    expect(res.issue).toMatchObject({ reason: 'BAD_QUALITY', note: 'ঝাপসা', status: 'OPEN' });
    expect(Object.keys(db.order)).toEqual(['findUnique']);
  });

  it('an unpaid order can only report a payment problem', async () => {
    const { svc } = make({ ...paid, paymentStatus: 'PENDING' });
    await expect(svc.report('o1', { reason: 'BAD_QUALITY' })).rejects.toThrow();
    await expect(svc.report('o1', { reason: 'PAYMENT' })).resolves.toBeTruthy();
    await expect(svc.report('o1', { reason: 'HACK' })).rejects.toThrow();
  });

  it('a shop cannot close another shop\'s problem', async () => {
    const { svc, db } = make(paid, { id: 'i', kioskId: 'K1' });
    await expect(svc.resolve({ kiosk: { deviceId: 'K2' } }, 'i', 'REPRINTED')).rejects.toThrow();
    expect(db.orderIssue.update).not.toHaveBeenCalled();
    await expect(svc.resolve({ kiosk: { deviceId: 'K1' } }, 'i', 'REPRINTED'))
      .resolves.toMatchObject({ status: 'RESOLVED', resolvedBy: 'shop:K1' });
  });
});

describe('texts', () => {
  const answer = (body: any, ok = true) =>
    (global.fetch = jest.fn(async () => ({ ok, status: 200, json: async () => body })) as any);

  it('Alpha SMS: only error 0 is a sent text', async () => {
    process.env.ALPHA_SMS_API_KEY = 'key';
    const f = answer({ error: 0 });
    await expect(sendSms('01700000000', 'hi')).resolves.toBe(true);
    const [url, init] = (f as any).mock.calls[0];
    expect(url).toBe('https://api.sms.net.bd/sendsms');
    expect(init.body.get('to')).toBe('01700000000');
    answer({ error: 417, msg: 'Insufficient balance' });
    await expect(sendSms('01700000000', 'hi')).resolves.toBe(false);
  });

  it('nothing set means nothing is sent', async () => {
    delete process.env.ALPHA_SMS_API_KEY; delete process.env.SMS_WEBHOOK_URL;
    const f = answer({});
    expect(smsConfigured()).toBe(false);
    await expect(sendSms('01700000000', 'hi')).resolves.toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it('"ready" goes out once, and only when switched on', async () => {
    process.env.ALPHA_SMS_API_KEY = 'key';
    const f = answer({ error: 0 });
    const order = { kioskId: 'K1', paymentStatus: 'COMPLETED', printStatus: 'PRINTING',
      orderNumber: 7, userPhone: '+8801700000000', customer: null };
    const db: any = { order: {
      findUnique: jest.fn(async () => ({ ...order })),
      update: jest.fn(async ({ data }: any) => Object.assign(order, data)),
    } };
    const gateway = new PrintGateway(db);
    gateway.server = { to: () => ({ emit: () => true }) } as any;
    const client: any = { id: 's', data: { deviceId: 'K1' } };
    const done = (n: number) => gateway.handlePrintStatus(
      { orderId: 'o1', status: 'COMPLETED', deviceId: 'K1', eventId: `e${n}` } as any, client);
    await done(1);
    expect(f).not.toHaveBeenCalled(); // off by default
    order.printStatus = 'PRINTING';
    process.env.SMS_READY_ENABLED = 'true';
    await done(2);
    await done(3);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('shops asking to join', () => {
  it('checks the form and keeps the first request for a number', async () => {
    const db: any = { shopLead: { upsert: jest.fn(async () => ({})) } };
    const svc = new ShopLeadsService(db);
    const form = { shopName: 'মা কম্পিউটার', ownerName: 'রহিম', area: 'মিরপুর ১০', phone: '০১৭০০০০০০০০' };
    await expect(svc.create(form)).resolves.toEqual({ success: true });
    expect(db.shopLead.upsert.mock.calls[0][0]).toMatchObject({
      where: { phone: '01700000000' }, update: {} });
    await expect(svc.create({ ...form, phone: '123' })).rejects.toThrow();
    await expect(svc.create({ ...form, shopName: '' })).rejects.toThrow();
  });
});
