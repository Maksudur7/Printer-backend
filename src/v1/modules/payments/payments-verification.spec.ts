// Prisma client is generated at deploy time; stub it for unit tests.
jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  KioskStatus: {},
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE' },
}));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));

import { PaymentsService } from './payments.service';

function makeService(orderOverrides: any = {}) {
  const order = {
    id: 'order-1', paymentStatus: 'PENDING', printStatus: 'WAITING_FOR_PAYMENT',
    totalAmount: 100, kioskId: 'K1', serviceType: 'GENERAL_PRINT',
    filePath: 'a.pdf', copyCount: 1, paperSize: 'A4', ...orderOverrides,
  };
  const prisma: any = {
    order: {
      findUnique: jest.fn().mockResolvedValue(order),
      update: jest.fn().mockResolvedValue(order),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    payment: {
      create: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    kiosk: { findUnique: jest.fn().mockResolvedValue({ printers: [] }) },
    photoJob: { findUnique: jest.fn().mockResolvedValue(null) },
    designJob: { findFirst: jest.fn().mockResolvedValue(null) },
    documentJob: { findUnique: jest.fn().mockResolvedValue(null) },
    printJob: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
  };
  const gateway: any = { sendPrintJob: jest.fn(() => true) };
  return { svc: new PaymentsService(prisma, gateway), prisma, gateway, order };
}

describe('gateway payment verification (audit regressions)', () => {
  const OLD_ENV = { ...process.env };
  afterEach(() => { process.env = { ...OLD_ENV }; jest.restoreAllMocks(); });

  it('rejects unverified Nagad callback (caller-supplied amount)', async () => {
    const { svc, prisma, gateway } = makeService();
    await expect(
      svc.completeGatewayPayment('NAGAD', { orderId: 'order-1', amount: 100 }),
    ).rejects.toThrow(/not verified/);
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('rejects bKash callback without paymentID (no execute step)', async () => {
    process.env.BKASH_APP_KEY = 'k'; process.env.BKASH_APP_SECRET = 's';
    process.env.BKASH_USERNAME = 'u'; process.env.BKASH_PASSWORD = 'p';
    const { svc, prisma, gateway } = makeService();
    await expect(
      svc.completeGatewayPayment('BKASH', { orderId: 'order-1', amount: 100 }),
    ).rejects.toThrow(/paymentID/);
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('rejects SSLCommerz val_id replayed from another order', async () => {
    process.env.SSLCOMMERZ_STORE_ID = 'store';
    process.env.SSLCOMMERZ_STORE_PASSWORD = 'pw';
    global.fetch = jest.fn().mockResolvedValue({
      json: async () => ({
        status: 'VALID', value_a: 'other-order', tran_id: 't1',
        amount: '100', currency: 'BDT',
      }),
    }) as any;
    const { svc, prisma, gateway } = makeService();
    await expect(
      svc.completeGatewayPayment('SSLCOMMERZ', {
        value_a: 'order-1', tran_id: 't1', val_id: 'v1', amount: '100',
      }),
    ).rejects.toThrow(/mismatch/);
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('duplicate cash-confirm claim does not double-pay or dispatch', async () => {
    const { svc, prisma, gateway } = makeService();
    prisma.order.updateMany.mockResolvedValue({ count: 0 });
    const res: any = await svc.confirmCashPayment('order-1');
    expect(res.message).toMatch(/already paid/);
    expect(prisma.payment.create).not.toHaveBeenCalled();
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });
});
