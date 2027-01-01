// What happens when a payment company is slow, silent or repeats itself.
jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  KioskStatus: {},
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE' },
}));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));

import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { forgetBkashSession, GatewayUnreachable } from './gateway-client';
import { availableShopMethods, gatewayConfig, sslcommerzInitPayload } from './gateways';

const OLD_ENV = { ...process.env };

function make(orderOverrides: any = {}) {
  const order: any = {
    id: 'order-1', paymentStatus: 'PENDING', printStatus: 'WAITING_FOR_PAYMENT',
    totalAmount: 100, kioskId: 'K1', serviceType: 'GENERAL_PRINT',
    filePath: 'a.pdf', copyCount: 1, paperSize: 'A4', ...orderOverrides,
  };
  const session = { id: 'p1', orderId: 'order-1', transactionId: 'PAY1',
    method: 'BKASH', status: 'INITIATED' };
  const prisma: any = {
    order: {
      findUnique: jest.fn(async () => ({ ...order })),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (!where.paymentStatus.in.includes(order.paymentStatus)) return { count: 0 };
        Object.assign(order, data);
        return { count: 1 };
      }),
    },
    payment: {
      create: jest.fn(async () => ({})),
      findUnique: jest.fn(async ({ where }: any) =>
        where.transactionId === 'PAY1' ? session : null),
      findMany: jest.fn(async () => [session]),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    kiosk: { findUnique: jest.fn(async () => ({ printers: [], commissionRate: 12 })) },
    printJob: { create: jest.fn(async () => ({})) },
  };
  const gateway: any = { sendPrintJob: jest.fn(() => true) };
  return { svc: new PaymentsService(prisma, gateway), prisma, gateway, order };
}

/** Answer each bKash/SSLCommerz address from a table; a function may throw. */
function answers(table: Record<string, any>) {
  const calls: string[] = [];
  global.fetch = jest.fn(async (url: any) => {
    const key = Object.keys(table).find((k) => String(url).includes(k));
    calls.push(key ?? String(url));
    const value = key ? table[key] : {};
    return { json: async () => (typeof value === 'function' ? value() : value) };
  }) as any;
  return calls;
}

const down = () => { throw new Error('timeout'); };
const PAID = { statusCode: '0000', transactionStatus: 'Completed', trxID: 'TRX1',
  amount: '100', currency: 'BDT' };

beforeEach(() => {
  forgetBkashSession();
  Object.assign(process.env, {
    BKASH_APP_KEY: 'k', BKASH_APP_SECRET: 's', BKASH_USERNAME: 'u', BKASH_PASSWORD: 'p',
  });
});
afterEach(() => { process.env = { ...OLD_ENV }; jest.restoreAllMocks(); });

const TOKEN = { 'token/grant': { id_token: 't', expires_in: 3600 } };

describe('bKash', () => {
  it('checks the payment when execute never answers, then prints once', async () => {
    const { svc, prisma, gateway } = make();
    answers({ ...TOKEN, execute: down,
      'payment/status': { ...PAID, merchantInvoice: 'order-1' } });
    const res: any = await svc.completeGatewayPayment('BKASH',
      { paymentID: 'PAY1', orderId: 'order-1', status: 'success' });
    expect(res.orderId).toBe('order-1');
    expect(gateway.sendPrintJob).toHaveBeenCalledTimes(1);
    expect(prisma.payment.create.mock.calls[0][0].data)
      .toMatchObject({ transactionId: 'TRX1', status: 'SETTLED', commissionRate: 12 });
  });

  it('reports "unreachable", not "failed", when nothing answers', async () => {
    const { svc, gateway } = make();
    answers({ ...TOKEN, execute: down, 'payment/status': down });
    await expect(svc.completeGatewayPayment('BKASH', { paymentID: 'PAY1', orderId: 'order-1' }))
      .rejects.toBeInstanceOf(GatewayUnreachable);
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('reloading the return page neither charges nor prints again', async () => {
    const { svc, gateway } = make({ paymentStatus: 'COMPLETED' });
    const calls = answers({ ...TOKEN, execute: PAID });
    const res: any = await svc.completeGatewayPayment('BKASH',
      { paymentID: 'PAY1', orderId: 'order-1' });
    expect(res.duplicate).toBe(true);
    expect(calls).toEqual([]);
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('refuses money whose order cannot be proven', async () => {
    const { svc, gateway } = make();
    answers({ ...TOKEN, execute: PAID });
    await expect(svc.completeGatewayPayment('BKASH', { paymentID: 'OTHER', orderId: 'order-1' }))
      .rejects.toThrow(/reference missing/);
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('a repeated callback cannot revive a refunded order', async () => {
    const { svc, gateway } = make({ paymentStatus: 'REFUNDED' });
    answers({ ...TOKEN, execute: { ...PAID, merchantInvoiceNumber: 'order-1' } });
    await expect(svc.completeGatewayPayment('BKASH', { paymentID: 'PAY1', orderId: 'order-1' }))
      .rejects.toThrow(/refunded/);
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('asks for one token, not one per call', async () => {
    const { svc } = make();
    const calls = answers({ ...TOKEN, execute: down,
      'payment/status': { ...PAID, merchantInvoice: 'order-1' } });
    await svc.completeGatewayPayment('BKASH', { paymentID: 'PAY1', orderId: 'order-1' });
    expect(calls.filter((c) => c === 'token/grant')).toHaveLength(1);
  });
});

describe('recheck of unfinished payments', () => {
  it('settles and prints a payment whose callback never came', async () => {
    const { svc, gateway, order } = make();
    answers({ ...TOKEN, 'payment/status': { ...PAID, merchantInvoice: 'order-1' } });
    await expect(svc.recheckOpenPayments()).resolves.toBe(1);
    expect(order.paymentStatus).toBe('COMPLETED');
    expect(gateway.sendPrintJob).toHaveBeenCalledTimes(1);
  });

  it('leaves an abandoned payment alone', async () => {
    const { svc, gateway } = make();
    answers({ ...TOKEN, 'payment/status': { statusCode: '0000', transactionStatus: 'Initiated' } });
    await expect(svc.recheckOpenPayments()).resolves.toBe(0);
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });
});

describe('the customer always lands on a page', () => {
  const res = () => ({ redirect: jest.fn() }) as any;
  const run = async (error?: Error) => {
    process.env.FRONTEND_URL = 'https://shop.example/';
    const payments: any = { completeGatewayPayment: error
      ? jest.fn().mockRejectedValue(error)
      : jest.fn().mockResolvedValue({ orderId: 'order-1' }) };
    const r = res();
    await new PaymentsController(payments, {} as any)
      .bkashCallback({ status: 'success', orderId: 'order-1', paymentID: 'PAY1' }, r);
    return r.redirect.mock.calls[0];
  };

  it('success, failure and no answer each have their own page', async () => {
    expect(await run()).toEqual([303, 'https://shop.example/payment/success?orderId=order-1']);
    expect(await run(new Error('no'))).toEqual(
      [303, 'https://shop.example/checkout?orderId=order-1&status=failed']);
    expect(await run(new GatewayUnreachable('bKash'))).toEqual(
      [303, 'https://shop.example/payment/success?orderId=order-1']);
  });

  it('works even without an order id', () => {
    process.env.FRONTEND_URL = 'https://shop.example';
    const r = res();
    new PaymentsController({} as any, {} as any).sslcommerzFail(undefined, r);
    expect(r.redirect).toHaveBeenCalledWith(303, 'https://shop.example/payment/fail');
  });
});

describe('gateway settings', () => {
  it('example text from .env.example does not count as a key', () => {
    process.env.SSLCOMMERZ_STORE_ID = 'your_store_id';
    process.env.SSLCOMMERZ_STORE_PASSWORD = 'your_store_password';
    delete process.env.STRIPE_SECRET_KEY;
    expect(gatewayConfig('SSLCOMMERZ').configured).toBe(false);
    expect(availableShopMethods(['CASH', 'CARD'])).toEqual(['CASH']);
  });

  it('sends every field SSLCommerz requires', () => {
    const p = sslcommerzInitPayload({ id: 'order-1', totalAmount: 20 }, 't', 'https://api');
    for (const key of ['shipping_method', 'num_of_item', 'product_profile', 'product_name',
      'product_category', 'cus_name', 'cus_email', 'cus_add1', 'cus_city', 'cus_postcode',
      'cus_country', 'cus_phone', 'ipn_url', 'success_url', 'fail_url', 'cancel_url']) {
      expect(p.get(key)).toBeTruthy();
    }
  });
});
