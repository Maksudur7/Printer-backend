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
    id: 'order-1',
    orderNumber: 42,
    paymentStatus: 'PENDING',
    printStatus: 'WAITING_FOR_PAYMENT',
    totalAmount: 100,
    paidAmount: 0,
    kioskId: 'K1',
    serviceType: 'PHOTO_STUDIO',
    filePath: 'a.jpg',
    fileName: 'a.jpg',
    copyCount: 2,
    paperSize: '4R',
    createdAt: new Date(Date.now() - 15 * 60 * 1000),
    payments: [{ createdAt: new Date() }],
    photoJob: { token: 'PH-20261218-ABCD' },
    designJob: null,
    documentJob: null,
    customer: { name: 'Rahim', phone: '01712345678' },
    ...orderOverrides,
  };
  const prisma: any = {
    order: {
      findUnique: jest.fn().mockResolvedValue(order),
      findMany: jest.fn().mockResolvedValue([order]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    payment: { create: jest.fn().mockResolvedValue({}) },
    kiosk: { findUnique: jest.fn().mockResolvedValue({ printers: [] }) },
    photoJob: { findUnique: jest.fn().mockResolvedValue({ status: 'READY', sheetImagePath: 'photos/sheets/a.jpg' }) },
    designJob: { findFirst: jest.fn().mockResolvedValue(null) },
    documentJob: { findUnique: jest.fn().mockResolvedValue(null) },
    printJob: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
  };
  const gateway: any = { sendPrintJob: jest.fn(() => true) };
  const storage: any = { getSignedUrl: jest.fn(() => 'https://signed/x') };
  return {
    svc: new PaymentsService(prisma, gateway, storage),
    prisma,
    gateway,
    order,
  };
}

describe('cash-pending operator queue', () => {
  it('lists cash-intent orders with amount/token/kiosk/age, scoped to kiosk', async () => {
    const { svc, prisma } = makeService();
    const res: any = await svc.listCashPending({ kioskScope: 'K1' });
    const where = prisma.order.findMany.mock.calls[0][0].where;
    expect(where.kioskId).toBe('K1');
    expect(where.paymentStatus).toEqual({ in: ['PENDING', 'PARTIAL'] });
    expect(where.printStatus).toBe('WAITING_FOR_PAYMENT');
    expect(where.payments.some.transactionId.startsWith).toBe('CASH-INTENT-');
    expect(res.count).toBe(1);
    expect(res.orders[0]).toMatchObject({
      orderId: 'order-1',
      orderNumber: 42,
      token: 'PH-20261218-ABCD',
      kioskId: 'K1',
      totalAmount: 100,
      amountDue: 100,
      currency: 'BDT',
      cashIntent: true,
      customerName: 'Rahim',
      phoneLast4: '5678',
    });
    expect(res.orders[0].ageSeconds).toBeGreaterThanOrEqual(15 * 60 - 5);
    // Full phone never leaves the server in the queue payload.
    expect(JSON.stringify(res)).not.toContain('01712345678');
  });

  it('admin can filter by kiosk; includeUnmarked drops the marker filter', async () => {
    const { svc, prisma } = makeService();
    await svc.listCashPending({
      kioskId: 'K9',
      includeUnmarked: true,
      limit: 500,
    });
    const arg = prisma.order.findMany.mock.calls[0][0];
    expect(arg.where.kioskId).toBe('K9');
    expect(arg.where.payments).toBeUndefined();
    expect(arg.take).toBe(100); // limit clamped
    expect(arg.orderBy).toEqual({ createdAt: 'asc' }); // FIFO
  });

  it('kiosk scope overrides a conflicting kioskId query', async () => {
    const { svc, prisma } = makeService();
    await svc.listCashPending({ kioskScope: 'K1', kioskId: 'OTHER' });
    expect(prisma.order.findMany.mock.calls[0][0].where.kioskId).toBe('K1');
  });

  it('cash intent marker is idempotent (duplicate create swallowed)', async () => {
    const { svc, prisma, gateway } = makeService();
    prisma.payment.create.mockRejectedValue(Object.assign(new Error('unique constraint'), { code: 'P2002' }));
    const res: any = await svc.recordCashIntent('order-1');
    expect(res.success).toBe(true);
    expect(res.requiresOperatorConfirmation).toBe(true);
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });
});

describe('cash-confirm idempotency', () => {
  it('already-paid order: success, no payment row, no dispatch', async () => {
    const { svc, prisma, gateway } = makeService({
      paymentStatus: 'COMPLETED',
      printStatus: 'QUEUED',
    });
    const res: any = await svc.confirmCashPayment('order-1');
    expect(res).toMatchObject({
      success: true,
      alreadyPaid: true,
      dispatched: false,
    });
    expect(prisma.payment.create).not.toHaveBeenCalled();
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('says a photo is still being made instead of blaming the machine', async () => {
    const { svc, prisma, gateway } = makeService();
    prisma.photoJob.findUnique.mockResolvedValue({ status: 'PROCESSING' });
    const res: any = await svc.confirmCashPayment('order-1');
    expect(res).toMatchObject({ success: true, dispatched: false, awaitingPhoto: true });
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('first confirm pays once and dispatches once', async () => {
    const { svc, prisma, gateway } = makeService();
    const res: any = await svc.confirmCashPayment('order-1');
    expect(res).toMatchObject({
      success: true,
      alreadyPaid: false,
      dispatched: true,
    });
    expect(prisma.payment.create).toHaveBeenCalledTimes(1);
    expect(gateway.sendPrintJob).toHaveBeenCalledTimes(1);
  });

  it('refuses to re-queue an already printed unpaid order', async () => {
    const { svc, prisma, gateway } = makeService({ printStatus: 'COMPLETED' });
    await expect(svc.confirmCashPayment('order-1')).rejects.toThrow(
      /duplicate print/,
    );
    expect(prisma.payment.create).not.toHaveBeenCalled();
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });
});
