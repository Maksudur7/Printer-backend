import 'reflect-metadata';

jest.mock('@prisma/client', () => ({ PrismaClient: class {} }));
jest.mock('../../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

import { Logger } from '@nestjs/common';
import { availableShopMethods, notConfigured } from './gateways';
import { ConfigService } from '../config/config.service';

const KEYS = [
  'BKASH_APP_KEY', 'BKASH_APP_SECRET', 'BKASH_USERNAME', 'BKASH_PASSWORD',
  'NAGAD_MERCHANT_ID', 'NAGAD_PUBLIC_KEY', 'NAGAD_PRIVATE_KEY',
  'SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASSWORD', 'STRIPE_SECRET_KEY',
];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const set = (...keys: string[]) => keys.forEach((k) => (process.env[k] = 'x'));

beforeEach(() => KEYS.forEach((k) => delete process.env[k]));
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe('checkout offers only payment methods that work', () => {
  it('with no gateway keys only cash is offered', () => {
    expect(availableShopMethods(['CASH', 'BKASH', 'NAGAD', 'CARD'])).toEqual(['CASH']);
  });

  it('adds a gateway once all its keys are set', () => {
    set('BKASH_APP_KEY', 'BKASH_APP_SECRET', 'BKASH_USERNAME');
    expect(availableShopMethods(['CASH', 'BKASH'])).toEqual(['CASH']);
    set('BKASH_PASSWORD', 'SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASSWORD');
    expect(availableShopMethods(['CASH', 'BKASH', 'CARD'])).toEqual(['CASH', 'BKASH', 'CARD']);
  });

  it('never offers Nagad, whose payment flow is not built', () => {
    set('NAGAD_MERCHANT_ID', 'NAGAD_PUBLIC_KEY', 'NAGAD_PRIVATE_KEY');
    expect(availableShopMethods(['CASH', 'NAGAD'])).toEqual(['CASH']);
  });

  it('respects a shop that turned cash off', () => {
    expect(availableShopMethods(['BKASH'])).toEqual([]);
  });

  it('GET /v1/pricing reports them without changing the shop setting', async () => {
    const prisma: any = { config: { findFirst: jest.fn(async () => ({})) } };
    const table: any = await new ConfigService(prisma).pricing();
    expect(table.availablePaymentMethods).toEqual(['CASH']);
    expect(table.paymentMethods).toEqual(['CASH', 'BKASH', 'NAGAD', 'CARD']);
  });

  it('tells the customer nothing about server settings', () => {
    const log = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const res = notConfigured('BKASH');
    expect(res.message).not.toMatch(/BKASH_|missing|configured/i);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('BKASH_APP_KEY'));
    log.mockRestore();
  });
});
