/**
 * MUST-gap fixes (2026-12-18): fail-closed config/lock, cross-shop
 * download guard, idempotency, token entropy + PIN transport, phone
 * normalization, refund state machine, monitoring hooks.
 */
/**
 * Prisma client is not generated in this environment (generate needs
 * network; pre-existing). Mock the client module so service classes
 * can load; all DB access in these tests is via hand-written mocks.
 */
jest.mock('@prisma/client', () => {
  const enumOf = (values: string[]) =>
    Object.fromEntries(values.map((v) => [v, v]));
  class PrismaClient {
    constructor(..._args: any[]) {}
    async $connect() {}
    async $disconnect() {}
  }
  return {
    PrismaClient,
    PaymentStatus: enumOf(['PENDING', 'PARTIAL', 'COMPLETED', 'FAILED', 'REFUNDED']),
    PrintStatus: enumOf(['WAITING_FOR_PAYMENT', 'QUEUED', 'PRINTING', 'COMPLETED', 'FAILED']),
    PaperType: enumOf(['GLOSSY', 'MATTE', 'PLAIN']),
    DesignService: enumOf(['VISITING_CARD', 'ID_CARD_STUDENT', 'ID_CARD_OFFICE', 'BANNER', 'POSTER', 'LEAFLET', 'WEDDING_CARD', 'MILAD_CARD', 'CASH_MEMO', 'INVOICE']),
    DocumentType: enumOf(['CV_RESUME', 'BIODATA', 'LEGAL_DEED', 'AFFIDAVIT', 'GENERAL_TYPING', 'GOVT_FORM']),
    KioskStatus: enumOf(['ONLINE', 'OFFLINE', 'MAINTENANCE', 'OUT_OF_PAPER', 'OUT_OF_INK', 'SYSTEM_ERROR']),
    UserRole: enumOf(['ADMIN', 'SUPER_ADMIN', 'OPERATOR', 'USER']),
  };
});

jest.mock('../modules/job-search/job-search.service', () => ({
  JobSearchService: class {},
}));
jest.mock('../modules/job-search/otp.service', () => ({
  OtpService: class {},
}));

import { of } from 'rxjs';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  assertServiceEnabled,
  assertShopOrderAllowed,
  loadAppConfig,
  loadAppConfigStrict,
} from '../modules/config/app-config';
import { PaymentsService } from '../modules/payments/payments.service';
import { RefundsService, manualRefundReason } from '../modules/payments/refunds.service';
import { OrderService } from '../modules/order/order.service';
import { StorageService } from '../shared/storage/storage.service';
import {
  IdempotencyInterceptor,
  clearIdempotencyMemoryStore,
} from './idempotency.interceptor';
import {
  generateServiceToken,
  isServiceToken,
  normalizeServiceToken,
} from './utils/token.util';
import {
  normalizeBdPhoneNumber,
  normalizePin,
  tryNormalizeBdPhoneNumber,
} from './utils/phone.util';
import { CreateCustomerDto } from '../modules/customer/dto/create-customer.dto';
import { JobSearchController } from '../modules/job-search/job-search.controller';
import {
  emitAnalyticsEvent,
  sanitizeMonitoringFields,
} from './monitoring';

const dbDown = () => {
  throw new Error('db down');
};

describe('1. fail-closed config / service switch / shop lock', () => {
  it('config DB error on order path = 503 retryable (not default ON)', async () => {
    const prisma: any = { config: { findFirst: dbDown } };
    await expect(assertServiceEnabled(prisma, 'photo', 'shop-1')).rejects.toMatchObject({
      status: 503,
      response: { code: 'CONFIG_UNAVAILABLE', retryable: true },
    });
    await expect(loadAppConfigStrict(prisma, 'shop-1')).rejects.toMatchObject({
      status: 503,
    });
  });

  it('shop DB error on order path = 503 (locked shop cannot sell)', async () => {
    const prisma: any = {
      config: { findFirst: async () => ({}) },
      kiosk: { findUnique: dbDown },
    };
    await expect(assertServiceEnabled(prisma, 'photo', 'shop-1')).rejects.toMatchObject({
      status: 503,
      response: { code: 'CONFIG_UNAVAILABLE' },
    });
    await expect(assertShopOrderAllowed(prisma, 'shop-1', 'reprint')).rejects.toMatchObject({
      status: 503,
    });
  });

  it('display config still falls back to defaults on DB error', async () => {
    const prisma: any = { config: { findFirst: dbDown } };
    const cfg = await loadAppConfig(prisma);
    expect(cfg.services.photo).toBe(true);
    expect(cfg.services.suit).toBe(false);
    expect(cfg.bwPrice).toBeGreaterThan(0);
  });

  it('payment init fails closed when shop row cannot be read', async () => {
    const prisma: any = {
      order: {
        findUnique: async () => ({
          id: 'o1', kioskId: 'shop-1', paymentStatus: 'PENDING', totalAmount: 100,
        }),
      },
      kiosk: { findUnique: dbDown },
    };
    const svc = new PaymentsService(prisma, {} as any);
    await expect(svc.initPayment('o1', 'BKASH')).rejects.toMatchObject({
      status: 503,
      response: { code: 'CONFIG_UNAVAILABLE', retryable: true },
    });
    await expect(svc.recordCashIntent('o1')).rejects.toMatchObject({ status: 503 });
  });

  it('payment init fails closed when shop row is missing', async () => {
    const prisma: any = {
      order: {
        findUnique: async () => ({
          id: 'o1', kioskId: 'ghost', paymentStatus: 'PENDING', totalAmount: 100,
        }),
      },
      kiosk: { findUnique: async () => null },
    };
    const svc = new PaymentsService(prisma, {} as any);
    await expect(svc.initPayment('o1', 'CASH')).rejects.toMatchObject({ status: 503 });
  });
});

describe('2. order download cross-shop guard + signed scope', () => {
  const prismaWithOwner = (owner: string | null): any => ({
    order: {
      findMany: async () => (owner ? [{ kioskId: owner }] : []),
    },
    photoJob: { findMany: async () => [] },
    designJob: { findMany: async () => [] },
    documentJob: { findMany: async () => [] },
    templateJob: { findMany: async () => [] },
    template: { findFirst: async () => null },
  });

  it('kiosk can download own shop file, not another shop / orphan', async () => {
    const svc = new OrderService(prismaWithOwner('shop-1'), {} as any);
    await expect(
      svc.assertDownloadAllowed('abc.pdf', { kioskDeviceId: 'shop-1' }),
    ).resolves.toBeUndefined();
    await expect(
      svc.assertDownloadAllowed('abc.pdf', { kioskDeviceId: 'shop-2' }),
    ).rejects.toMatchObject({ status: 403 });
    const orphan = new OrderService(prismaWithOwner(null), {} as any);
    await expect(
      orphan.assertDownloadAllowed('abc.pdf', { kioskDeviceId: 'shop-1' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      orphan.assertDownloadAllowed('abc.pdf', { isAdmin: true }),
    ).resolves.toBeUndefined();
  });

  it('signed URL scope is inside the signature (cannot swap shop)', () => {
    const storage = new StorageService();
    const url = new URL(storage.getSignedUrl('photos/a.jpg', 600, 'shop-1'));
    const key = url.searchParams.get('key')!;
    const exp = parseInt(url.searchParams.get('exp')!, 10);
    const sig = url.searchParams.get('sig')!;
    expect(url.searchParams.get('scope')).toBe('shop-1');
    expect(storage.verifyLocalSig(key, exp, sig, 'shop-1')).toBe(true);
    expect(storage.verifyLocalSig(key, exp, sig, 'shop-2')).toBe(false);
    expect(storage.verifyLocalSig(key, exp, sig)).toBe(false);
    // Legacy unscoped links still verify.
    const legacy = new URL(storage.getSignedUrl('photos/a.jpg', 600));
    expect(
      storage.verifyLocalSig(
        legacy.searchParams.get('key')!,
        parseInt(legacy.searchParams.get('exp')!, 10),
        legacy.searchParams.get('sig')!,
      ),
    ).toBe(true);
  });
});

describe('3. idempotency keys (order + payment)', () => {
  const ctx = (req: any) =>
    ({
      switchToHttp: () => ({ getRequest: () => req }),
    }) as any;
  const handler = (fn: () => any) => ({ handle: () => of(fn()) }) as any;

  beforeEach(() => clearIdempotencyMemoryStore());

  it('same key + same payload replays; handler runs once', async () => {
    const interceptor = new IdempotencyInterceptor(undefined as any);
    let calls = 0;
    const makeReq = () => ({
      method: 'POST',
      url: '/v1/design-studio/jobs',
      headers: { 'idempotency-key': 'req-123' },
      body: { kioskId: 'shop-1', templateId: 't1' },
      params: {},
    });
    const first: any = await interceptor.intercept(
      ctx(makeReq()),
      handler(() => ({ orderId: `o${++calls}` })),
    );
    const second: any = await interceptor.intercept(
      ctx(makeReq()),
      handler(() => ({ orderId: `o${++calls}` })),
    );
    const { lastValueFrom } = require('rxjs');
    expect(await lastValueFrom(first)).toEqual({ orderId: 'o1' });
    expect(await lastValueFrom(second)).toEqual({ orderId: 'o1' });
    expect(calls).toBe(1);
  });

  it('same key + different payload = 409; clientRequestId body works', async () => {
    const interceptor = new IdempotencyInterceptor(undefined as any);
    const req = (copyCount: number) => ({
      method: 'POST',
      url: '/v1/payments/initiate',
      headers: {},
      body: { orderId: 'o1', method: 'BKASH', clientRequestId: 'pay-1', copyCount },
      params: {},
    });
    await interceptor.intercept(ctx(req(1)), handler(() => ({ url: 'u1' })));
    await expect(
      interceptor.intercept(ctx(req(2)), handler(() => ({ url: 'u2' }))),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'IDEMPOTENCY_KEY_REUSED' },
    });
  });

  it('no key = pass-through; header/body mismatch = 400', async () => {
    const interceptor = new IdempotencyInterceptor(undefined as any);
    let calls = 0;
    const noKey = {
      method: 'POST', url: '/v1/order/upload', headers: {}, body: {}, params: {},
    };
    await interceptor.intercept(ctx(noKey), handler(() => ++calls));
    await interceptor.intercept(ctx(noKey), handler(() => ++calls));
    expect(calls).toBe(2);
    await expect(
      interceptor.intercept(
        ctx({
          method: 'POST', url: '/v1/order/upload',
          headers: { 'idempotency-key': 'a' },
          body: { clientRequestId: 'b' }, params: {},
        }),
        handler(() => 1),
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('DB-backed record is used when the model exists', async () => {
    const rows = new Map<string, any>();
    const prisma: any = {
      idempotencyRecord: {
        findUnique: async ({ where }: any) =>
          rows.get(`${where.scope_key.scope}\n${where.scope_key.key}`) || null,
        create: async ({ data }: any) => {
          const id = `${data.scope}\n${data.key}`;
          if (rows.has(id)) throw Object.assign(new Error('dup'), { code: 'P2002' });
          rows.set(id, { ...data });
          return data;
        },
        update: async ({ where, data }: any) => {
          const id = `${where.scope_key.scope}\n${where.scope_key.key}`;
          Object.assign(rows.get(id), data);
          return rows.get(id);
        },
        delete: async ({ where }: any) => {
          rows.delete(`${where.scope_key.scope}\n${where.scope_key.key}`);
        },
      },
    };
    const interceptor = new IdempotencyInterceptor(prisma);
    const req = () => ({
      method: 'POST', url: '/v1/template-studio/jobs',
      headers: { 'idempotency-key': 'k1' },
      body: { kioskId: 's1', slug: 'cv' }, params: {},
    });
    await interceptor.intercept(ctx(req()), handler(() => ({ jobId: 'j1' })));
    expect([...rows.values()][0].status).toBe('COMPLETED');
    const replay: any = await interceptor.intercept(
      ctx(req()),
      handler(() => ({ jobId: 'j2' })),
    );
    const { lastValueFrom } = require('rxjs');
    expect(await lastValueFrom(replay)).toEqual({ jobId: 'j1' });
  });
});

describe('4. token entropy + PIN transport', () => {
  it('new tokens have 8-char unambiguous segment; old 4-char valid', () => {
    for (let i = 0; i < 50; i++) {
      const token = generateServiceToken('PH');
      expect(token).toMatch(/^PH-\d{8}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
      expect(isServiceToken(token)).toBe(true);
    }
    expect(isServiceToken('PH-20261218-8K7M')).toBe(true); // legacy
    expect(normalizeServiceToken(' ph-20261218-8k7m4q2z ')).toBe(
      'PH-20261218-8K7M4Q2Z',
    );
  });

  it('PIN accepted via header and POST body, query still works', async () => {
    const seen: any[] = [];
    const controller = new JobSearchController(
      { search: async (q: string, auth: any) => seen.push([q, auth]) } as any,
      {} as any,
    );
    await controller.search('01712345678', undefined, undefined, '1234');
    await controller.searchPost({ q: '01712345678', pin: '5678' });
    await controller.search('01712345678', '9999');
    expect(seen[0][1].pin).toBe('1234');
    expect(seen[1][1].pin).toBe('5678');
    expect(seen[2][1].pin).toBe('9999');
  });
});

describe('5. phone normalization everywhere', () => {
  it.each([
    ['01712345678', '01712345678'],
    ['+8801712345678', '01712345678'],
    ['+880 1712-345678', '01712345678'],
    ['8801712345678', '01712345678'],
    ['০১৭১২৩৪৫৬৭৮', '01712345678'],
    ['+৮৮০ ১৭১২ ৩৪৫৬৭৮', '01712345678'],
    ['1712345678', '01712345678'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeBdPhoneNumber(input)).toBe(expected);
    expect(tryNormalizeBdPhoneNumber(input)).toBe(expected);
  });

  it('DTO transforms +880/Bengali phone and Bengali PIN', async () => {
    const dto = plainToInstance(CreateCustomerDto, {
      phone: '+880 1712-345678',
      pin: '১২৩৪',
    });
    expect(dto.phone).toBe('01712345678');
    expect(dto.pin).toBe('1234');
    expect(await validate(dto)).toHaveLength(0);
    expect(normalizePin('১২৩৪')).toBe('1234');
  });
});

describe('6. refund state machine (no merchant keys)', () => {
  function mockPrisma() {
    const state: any = {
      order: {
        id: 'o1', kioskId: 'shop-1', paymentStatus: 'COMPLETED',
        paidAmount: 100, totalAmount: 100,
        payments: [{ id: 'p1', amount: 100, method: 'BKASH', transactionId: 'trx1' }],
      },
      refunds: [] as any[],
    };
    const prisma: any = {
      order: {
        findUnique: async () => state.order,
        update: async ({ data }: any) => Object.assign(state.order, data),
      },
      payment: { findUnique: async () => state.order.payments[0] },
      refundRequest: {
        create: async ({ data }: any) => {
          const row = { id: `r${state.refunds.length + 1}`, ...data, createdAt: new Date() };
          state.refunds.push(row);
          return row;
        },
        findFirst: async ({ where }: any) =>
          state.refunds.find(
            (r: any) =>
              r.orderId === where.orderId && where.status.in.includes(r.status),
          ) || null,
        findUnique: async ({ where }: any) =>
          state.refunds.find((r: any) => r.id === where.id) || null,
        findMany: async () => state.refunds,
        updateMany: async ({ where, data }: any) => {
          const row = state.refunds.find(
            (r: any) => r.id === where.id && r.status === where.status,
          );
          if (!row) return { count: 0 };
          Object.assign(row, data);
          return { count: 1 };
        },
      },
    };
    return { prisma, state };
  }

  it('no gateway keys -> MANUAL with note, order untouched until confirm', async () => {
    delete process.env.BKASH_APP_KEY;
    const { prisma, state } = mockPrisma();
    const svc = new RefundsService(prisma);
    const created = await svc.create({ orderId: 'o1', reason: 'print failed' }, 'admin1');
    expect(created.status).toBe('REQUESTED');
    // Duplicate active refund blocked.
    await expect(svc.create({ orderId: 'o1' })).rejects.toMatchObject({ status: 409 });

    const approved = await svc.approve(created.id, 'admin1');
    expect(approved.status).toBe('MANUAL');
    expect(approved.note).toMatch(/not configured|manual/i);
    // Never fake success: order still paid.
    expect(state.order.paymentStatus).toBe('COMPLETED');
    expect(state.order.paidAmount).toBe(100);

    await expect(
      svc.manualConfirm(created.id, { confirmed: false }),
    ).rejects.toMatchObject({ status: 400 });

    const done = await svc.manualConfirm(
      created.id,
      { confirmed: true, reference: 'bkash-ref-1' },
      'admin1',
    );
    expect(done.status).toBe('COMPLETED');
    expect(done.gatewayRef).toBe('bkash-ref-1');
    expect(state.order.paymentStatus).toBe('REFUNDED');
    expect(state.order.paidAmount).toBe(0);
    // Terminal: no further transitions.
    await expect(svc.fail(created.id)).rejects.toMatchObject({ status: 409 });
  });

  it('the refund screen takes an order number, and leaves cash to the shop', async () => {
    const { prisma, state } = mockPrisma();
    const svc = new RefundsService(prisma);
    for (const orderNumber of [undefined, '', 0, 1.5, 'x']) {
      await expect(svc.create({ orderNumber, onlineOnly: true })).rejects.toMatchObject({ status: 400 });
    }
    const made = await svc.create({ orderNumber: 7, onlineOnly: true });
    expect(made.status).toBe('REQUESTED');
    await svc.fail(made.id);
    state.order.payments[0].method = 'CASH';
    await expect(svc.create({ orderNumber: 7, onlineOnly: true })).rejects.toMatchObject({ status: 400 });
  });

  it('partial refund reduces paidAmount, keeps COMPLETED', async () => {
    const { prisma, state } = mockPrisma();
    state.order.payments[0].method = 'CASH';
    const svc = new RefundsService(prisma);
    const created = await svc.create({ orderId: 'o1', amount: 40 });
    const approved = await svc.approve(created.id);
    expect(approved.status).toBe('MANUAL');
    await svc.manualConfirm(created.id, { confirmed: true });
    expect(state.order.paymentStatus).toBe('COMPLETED');
    expect(state.order.paidAmount).toBe(60);
  });

  it('unpaid order / over-amount refund rejected; manual reasons honest', async () => {
    const { prisma, state } = mockPrisma();
    const svc = new RefundsService(prisma);
    await expect(svc.create({ orderId: 'o1', amount: 101 })).rejects.toMatchObject({
      status: 400,
    });
    state.order.paymentStatus = 'PENDING';
    await expect(svc.create({ orderId: 'o1' })).rejects.toMatchObject({ status: 400 });
    expect(manualRefundReason('CASH')).toMatch(/cash/i);
    expect(manualRefundReason('NAGAD')).toBeTruthy();
  });
});

describe('7. monitoring hooks (privacy-safe, no-op unset)', () => {
  const OLD = { ...process.env };
  afterEach(() => {
    process.env = { ...OLD };
    jest.restoreAllMocks();
  });

  it('strips PII fields', () => {
    expect(
      sanitizeMonitoringFields({
        orderId: 'o1', phone: '01712345678', name: 'X', token: 'PH-1',
        fileName: 'a.pdf', method: 'BKASH', amount: 100,
      } as any),
    ).toEqual({ orderId: 'o1', method: 'BKASH', amount: 100 });
  });

  it('no-op when env unset; posts sanitized event when set', async () => {
    const fetchMock = jest.fn(async (..._args: any[]) => ({ ok: true }));
    (global as any).fetch = fetchMock;
    delete process.env.ANALYTICS_WEBHOOK_URL;
    emitAnalyticsEvent('order_created', { orderId: 'o1' });
    expect(fetchMock).not.toHaveBeenCalled();

    process.env.ANALYTICS_WEBHOOK_URL = 'https://hooks.example/analytics';
    emitAnalyticsEvent('payment_failed', {
      orderId: 'o1', method: 'BKASH', phone: '01712345678',
    } as any);
    await new Promise((r) => setTimeout(r, 10));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    expect(body.type).toBe('payment_failed');
    expect(body.orderId).toBe('o1');
    expect(body.phone).toBeUndefined();
  });
});
