import 'reflect-metadata';

jest.mock('../../shared/prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));
jest.mock('pdfkit', () => class {});

import { CustomerService } from './customer.service';
import { publicShopView } from '../kiosk/kiosk.service';
import { BackupService } from '../maintenance/backup.service';
import { DETAILS_ERASED_MESSAGE } from '../../common/retention';
import { DesignStudioService } from '../design-studio/design-studio.service';
import { DocumentStudioService } from '../document-studio/document-studio.service';
import { TemplateStudioService } from '../template-studio/template-studio.service';

describe('H3: anonymous callers learn nothing about a customer', () => {
  const row = { id: 'c1', phone: '8801700000000', name: 'Rahim', email: null,
    totalSpent: 500, pinHash: 'x' };

  it('returns only the id for a number already on file, and changes nothing', async () => {
    const prisma: any = { customer: { findUnique: jest.fn(async () => row), upsert: jest.fn() } };
    const out = await new CustomerService(prisma).create(
      { phone: '01700000000', email: 'someone@else.test' } as any);
    expect(out).toEqual({ id: 'c1' });
    expect(prisma.customer.upsert).not.toHaveBeenCalled();
  });

  it('returns only the id for a new number', async () => {
    const prisma: any = { customer: { findUnique: jest.fn(async () => null),
      upsert: jest.fn(async () => row) } };
    const out = await new CustomerService(prisma).create({ phone: '01700000000' } as any);
    expect(out).toEqual({ id: 'c1' });
  });
});

describe('M8: the public view of a shop', () => {
  it('holds only what a customer needs', () => {
    const view = publicShopView({
      id: 'k1', deviceId: 'SHOP-1', name: 'Shop', location: 'Dhaka', status: 'ONLINE',
      commissionRate: 15, lastError: 'jam', softwareVersion: '1.2', totalRevenue: 9,
      apiSecret: 's', localIp: '10.0.0.2', wifiSsid: 'w', paperLevel: 3, inkLevel: 4,
      lastHeartbeat: new Date(), shopLocked: false, priceEditLocked: true, priceOverrides: null,
    });
    expect(Object.keys(view).sort()).toEqual(['deviceId', 'featureLocks', 'id', 'location',
      'lockedFeatures', 'name', 'paymentMethods', 'priceOverrides', 'shopLocked', 'status']);
  });
});

describe('H6: what a customer typed is erased with the files', () => {
  it('blanks the values of old jobs and keeps the records', async () => {
    const updateMany = () => jest.fn(async (_args: any) => ({ count: 0 }));
    const prisma: any = Object.fromEntries(
      ['photoJob', 'designJob', 'documentJob', 'templateJob', 'order']
        .map((m) => [m, { updateMany: updateMany() }]));
    const now = new Date('2026-12-26T00:00:00Z');

    await (new BackupService(prisma) as any)._nullifyExpiredPaths(now);

    for (const [model, field] of [['designJob', 'designData'],
      ['documentJob', 'docData'], ['templateJob', 'values']]) {
      const blank = prisma[model].updateMany.mock.calls
        .map((c: any[]) => c[0]).find((a: any) => field in a.data);
      expect(blank.data).toEqual({ [field]: {} });
      // 90 days back from "now"; amounts and the row itself stay.
      expect(blank.where.createdAt.lt.toISOString().slice(0, 10)).toBe('2026-09-27');
    }
  });
});

describe('H6: an erased job is not rendered blank', () => {
  it.each([
    ['design', DesignStudioService, { designData: {} }],
    ['document', DocumentStudioService, { docData: {} }],
    ['template', TemplateStudioService, { values: {} }],
  ])('refuses to render an old %s job again', async (_name, Service: any, data) => {
    // Paid, so only the erased details can stop a template render.
    const job = { id: 'j1', createdAt: new Date('2020-01-01'), orderId: 'o1',
      order: { paymentStatus: 'COMPLETED' }, ...data };
    await expect(Service.prototype.triggerRender.call(
      { findById: async () => job }, 'j1')).rejects.toMatchObject({ status: 400, message: DETAILS_ERASED_MESSAGE });
  });
});
