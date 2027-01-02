import 'reflect-metadata';

jest.mock('../../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

import { KioskService } from './kiosk.service';
import { onShopSessionsEnd } from '../../common/shop-sessions';
import { assertShopNotLocked, parseShopLocks } from '../config/shop-config';

const shop = (over: Record<string, unknown> = {}) => ({
  id: 'k1', deviceId: 'SHOP-1', name: 'Shop', status: 'ONLINE',
  totalRevenue: 0, apiSecret: 'old', shopLocked: false, deletedAt: null,
  ...over,
});
const removed = () => shop({ deletedAt: new Date(), status: 'OFFLINE', apiSecret: null });

function setup(row: any = shop()) {
  const write = jest.fn(async ({ data }: any) => ({ ...row, ...data }));
  // No delete methods: removing a shop must not be able to erase history.
  const prisma: any = {
    kiosk: {
      findUnique: jest.fn(async () => row),
      findMany: jest.fn(async () => [shop(), removed()]),
      update: write,
      create: jest.fn(),
    },
    order: {
      count: jest.fn(async () => 0),
      aggregate: jest.fn(async () => ({ _sum: { paidAmount: 5 } })),
    },
  };
  return { prisma, service: new KioskService(prisma) };
}

describe('removing a shop', () => {
  it('deactivates it and keeps every order and payment', async () => {
    const { prisma, service } = setup();

    const result = await service.remove('SHOP-1');

    const { data } = prisma.kiosk.update.mock.calls[0][0];
    expect(data.deletedAt).toBeInstanceOf(Date);
    expect(data).toMatchObject({ status: 'OFFLINE', apiSecret: null });
    expect(result.message).toMatch(/history is kept/i);
  });

  it('warns about paid orders that have not printed', async () => {
    const { prisma, service } = setup();
    prisma.order.count.mockResolvedValue(2);

    const result = await service.remove('SHOP-1');

    expect(result.unprintedPaidOrders).toBe(2);
    expect(result.message).toContain('2 paid order');
  });

  it('refuses changes to a removed shop with a clear message', async () => {
    const { prisma, service } = setup(removed());

    for (const change of [
      () => service.remove('SHOP-1'),
      () => service.adminToggleStatus('SHOP-1', 'ONLINE' as any),
      () => service.rotateSecret('SHOP-1'),
      () => service.updateInfo('SHOP-1', { name: 'x' }),
      () => service.updateLocks('SHOP-1', { shopLocked: false }),
      () => service.setCommissionRate('SHOP-1', 10),
    ]) {
      await expect(change()).rejects.toThrow(/removed/i);
    }
    // A customer scanning the old QR code is told it is closed.
    await expect(service.findOne('SHOP-1')).rejects.toThrow(/closed/i);
    expect(prisma.kiosk.update).not.toHaveBeenCalled();
  });

  it('hides removed shops from lists but keeps their revenue', async () => {
    const { service } = setup();

    expect(await service.findAll()).toHaveLength(1);
    const stats = await service.getDashboardStats();
    expect(stats.totalDevices).toBe(1);
    expect(stats.devices).toHaveLength(1);
    expect(stats.totalRevenue).toBe(5);
  });

  it('cannot take new orders or payments', () => {
    const locks = parseShopLocks(removed());
    expect(locks.shopLocked).toBe(true);
    let response: any;
    try {
      assertShopNotLocked(locks);
    } catch (err: any) {
      response = err.getResponse();
    }
    expect(response.code).toBe('SHOP_REMOVED');
  });

  it('registering the same machine number brings it back', async () => {
    const { prisma, service } = setup(removed());

    const result: any = await service.create({ deviceId: 'SHOP-1', name: 'New name' } as any);

    expect(prisma.kiosk.create).not.toHaveBeenCalled();
    const { data } = prisma.kiosk.update.mock.calls[0][0];
    expect(data).toMatchObject({ deletedAt: null, name: 'New name' });
    expect(data.apiSecret).toHaveLength(64);
    expect(result.apiSecret).toBe(data.apiSecret);
    // Its own percent comes back too.
    expect(data).not.toHaveProperty('commissionRate');
  });
});

describe('a new shop', () => {
  const made = async (over = {}) => {
    const { prisma, service } = setup(null);
    prisma.kiosk.create.mockImplementation(async ({ data }: any) => data);
    await service.create({ deviceId: 'NEW', name: 'New', ...over } as any);
    return prisma.kiosk.create.mock.calls[0][0].data.commissionRate;
  };

  it('is free unless a percent is given', async () => {
    expect(await made()).toBe(0);
    expect(await made({ commissionRate: 12.5 })).toBe(12.5);
  });
});

describe('the secret a shop PC logs in with', () => {
  it('is new each time, is shown with the addresses, and ends old sessions', async () => {
    const before = { b: process.env.BACKEND_URL, f: process.env.FRONTEND_URL };
    process.env.BACKEND_URL = 'https://api.example.com/';
    process.env.FRONTEND_URL = 'https://print.example.com';
    const ended: string[] = [];
    onShopSessionsEnd((id) => ended.push(id));
    try {
      const { service } = setup();
      const made: any = await service.rotateSecret('SHOP-1');
      expect(made).toMatchObject({ serverUrl: 'https://api.example.com', websiteUrl: 'https://print.example.com' });
      expect(made.apiSecret).toMatch(/^[0-9a-f]{64}$/);
      await service.remove('SHOP-1');
      expect(ended).toEqual(['SHOP-1', 'SHOP-1']);
    } finally {
      for (const [k, v] of [['BACKEND_URL', before.b], ['FRONTEND_URL', before.f]] as const) {
        if (v === undefined) delete process.env[k]; else process.env[k] = v;
      }
    }
  });
});
