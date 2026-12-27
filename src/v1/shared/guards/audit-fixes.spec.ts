// Audit-fix regressions: cross-shop kiosk auth, cash-confirm scope,
// Prisma error mapping. Prisma client is generated at deploy time.
jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  KioskStatus: {},
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE' },
}));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));

import { BadRequestException } from '@nestjs/common';
import { resolveDeviceId } from './kiosk-auth.guard';
import { PaymentsService } from '../../modules/payments/payments.service';
import { PrismaExceptionFilter } from '../../common/prisma-exception.filter';

describe('kiosk guard device resolution (cross-shop)', () => {
  const prisma: any = {
    order: {
      findUnique: jest.fn(async ({ where }: any) =>
        where.id === 'victim-order' ? { kioskId: 'victim-shop' } : null),
    },
    photoJob: { findUnique: jest.fn(async () => null) },
    designJob: { findUnique: jest.fn(async () => null) },
    documentJob: { findUnique: jest.fn(async () => null) },
    templateJob: { findUnique: jest.fn(async () => null) },
  };

  it('order owner wins over client-supplied kioskId (cash-confirm spoof)', async () => {
    const req = {
      params: {},
      body: { kioskId: 'attacker-shop', orderId: 'victim-order' },
      query: {},
      headers: {},
    };
    await expect(resolveDeviceId(prisma, req)).resolves.toBe('victim-shop');
  });

  it('route-param device still wins; supplied id is the fallback', async () => {
    await expect(
      resolveDeviceId(prisma, {
        params: { deviceId: 'shop-a' },
        body: { kioskId: 'shop-b' },
        query: {},
        headers: {},
      }),
    ).resolves.toBe('shop-a');
    await expect(
      resolveDeviceId(prisma, {
        params: {},
        body: {},
        query: { kioskId: 'shop-c' },
        headers: {},
      }),
    ).resolves.toBe('shop-c');
  });
});

describe('cash-confirm kiosk scope', () => {
  it('rejects confirming another shop\u2019s order', async () => {
    const prisma: any = {
      order: {
        findUnique: jest.fn(async () => ({
          id: 'o1',
          kioskId: 'victim-shop',
          paymentStatus: 'PENDING',
          printStatus: 'WAITING_FOR_PAYMENT',
          totalAmount: 100,
        })),
      },
    };
    const svc = new PaymentsService(prisma, { sendPrintJob: jest.fn() } as any);
    await expect(svc.confirmCashPayment('o1', 'attacker-shop')).rejects.toMatchObject({
      status: 403,
    });
  });

  it('cash intent surfaces non-duplicate DB errors', async () => {
    const prisma: any = {
      order: {
        findUnique: jest.fn(async () => ({
          id: 'o1',
          kioskId: 'shop-1',
          paymentStatus: 'PENDING',
          printStatus: 'WAITING_FOR_PAYMENT',
          totalAmount: 100,
        })),
      },
      kiosk: { findUnique: jest.fn(async () => ({ deviceId: 'shop-1', paymentMethods: null, shopLocked: false })) },
      payment: {
        create: jest.fn(async () => {
          throw Object.assign(new Error('db down'), { code: 'P1001' });
        }),
      },
    };
    const svc = new PaymentsService(prisma, { sendPrintJob: jest.fn() } as any);
    await expect(svc.recordCashIntent('o1')).rejects.toThrow('db down');
  });
});

describe('PrismaExceptionFilter', () => {
  function run(err: any) {
    const res: any = {
      statusCode: 0,
      body: null,
      status(c: number) {
        this.statusCode = c;
        return this;
      },
      json(b: any) {
        this.body = b;
        return this;
      },
    };
    const host: any = {
      switchToHttp: () => ({
        getResponse: () => res,
        getRequest: () => ({ method: 'GET', url: '/x' }),
      }),
    };
    new PrismaExceptionFilter().catch(err, host);
    return res;
  }

  it('maps P2025->404, P2002->409 without leaking internals', () => {
    const a = run(Object.assign(new Error('secret sql detail'), { code: 'P2025' }));
    expect(a.statusCode).toBe(404);
    expect(JSON.stringify(a.body)).not.toContain('secret sql');
    expect(run(Object.assign(new Error('dup'), { code: 'P2002' })).statusCode).toBe(409);
  });

  it('a bad or oversized request body is the sender\'s mistake, not a 500', () => {
    const big = run(Object.assign(new Error('request entity too large'), { statusCode: 413 }));
    expect(big.statusCode).toBe(413);
    const bad = run(Object.assign(new Error('unsupported charset'), { statusCode: 415 }));
    expect(bad.statusCode).toBe(415);
  });

  it('unknown errors are generic 500; HttpExceptions pass through', () => {
    const a = run(new Error('boom with credentials'));
    expect(a.statusCode).toBe(500);
    expect(JSON.stringify(a.body)).not.toContain('credentials');
    const b = run(new BadRequestException('bad input'));
    expect(b.statusCode).toBe(400);
    expect(b.body.message).toBe('bad input');
  });
});
