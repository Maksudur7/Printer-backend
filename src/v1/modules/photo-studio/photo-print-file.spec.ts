import 'reflect-metadata';

jest.mock('@prisma/client', () => ({
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE', PLAIN: 'PLAIN' },
  PaymentStatus: { PENDING: 'PENDING', COMPLETED: 'COMPLETED' },
  PrintStatus: {
    WAITING_FOR_PAYMENT: 'WAITING_FOR_PAYMENT',
    QUEUED: 'QUEUED',
  },
  Prisma: {},
  PrismaClient: class {},
}));
jest.mock('../../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));
jest.mock('../print-gateway/print.gateway', () => ({ PrintGateway: class {} }));
jest.mock('../customer/customer.service', () => ({ CustomerService: class {} }));
jest.mock('./sheetGenerator', () => ({
  generatePrintSheet: jest.fn(),
  saveSheetAndPdf: jest.fn(),
}));

import { PhotoStudioService } from './photo-studio.service';
import { PaymentsService } from '../payments/payments.service';
import { OrderService } from '../order/order.service';

const ORIGINAL = 'photos/originals/a_orig.jpg';
const PROCESSED = 'photos/processed/a.jpg';
const SHEET = 'photos/sheets/a.jpg';

/** A paid photo order whose job is still being processed by the shop PC. */
function makeWorld(jobOverrides: any = {}, orderOverrides: any = {}) {
  const job: any = {
    id: 'job-1', token: 'PH-1', kioskId: 'kiosk-1', orderId: 'order-1',
    status: 'PROCESSING', originalImagePath: ORIGINAL,
    processedImagePath: null, sheetImagePath: null, ...jobOverrides,
  };
  const order: any = {
    id: 'order-1', orderNumber: 1, kioskId: 'kiosk-1',
    serviceType: 'PHOTO_STUDIO', fileName: 'a.jpg', filePath: null,
    fileUrl: null, copyCount: 1, pageCount: 1, isColor: true,
    paperSize: '4R', totalAmount: 20, paymentStatus: 'COMPLETED',
    printStatus: 'QUEUED', ...orderOverrides,
  };
  const prisma: any = {
    photoJob: {
      findUnique: jest.fn(async () => job),
      update: jest.fn(async ({ data }: any) => Object.assign(job, data)),
    },
    order: {
      findUnique: jest.fn(async () => order),
      findMany: jest.fn(async () => [order]),
      update: jest.fn(async ({ data }: any) => Object.assign(order, data)),
    },
    kiosk: { findUnique: jest.fn(async () => ({ printers: [] })) },
    printJob: { create: jest.fn(async () => ({})) },
  };
  const gateway: any = {
    sendPrintJob: jest.fn(() => true),
    dispatchIfPaid: jest.fn(async () => undefined),
  };
  const storage: any = {
    saveFile: jest.fn(async () => undefined),
    getSignedUrl: jest.fn((key: string) => `https://files.test/${key}`),
  };
  const photo = new PhotoStudioService(prisma, gateway, {} as any, storage);
  const payments = new (PaymentsService as any)(prisma, gateway, storage);
  const orders = new (OrderService as any)(prisma, gateway, storage);
  const upload = (kind: string) =>
    photo.uploadStudioOutput(
      'job-1', 'kiosk-1',
      { buffer: Buffer.from('x'), originalname: 'o.jpg', mimetype: 'image/jpeg' } as any,
      kind,
    );
  return { job, order, gateway, upload, payments, orders };
}

describe('photo orders print only the finished sheet', () => {
  it('payment before processing finishes sends nothing', async () => {
    const { payments, order, gateway } = makeWorld();
    await (payments as any).dispatchPrint(order);
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('ignores the original stored on orders created before this rule', async () => {
    const { payments, order, gateway } = makeWorld({}, { filePath: ORIGINAL });
    await (payments as any).dispatchPrint(order);
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('sends the sheet, never the original, once the job is ready', async () => {
    const { payments, order, gateway } = makeWorld(
      { status: 'READY', processedImagePath: PROCESSED, sheetImagePath: SHEET },
      { filePath: ORIGINAL },
    );
    await (payments as any).dispatchPrint(order);
    expect(gateway.sendPrintJob).toHaveBeenCalledTimes(1);
    expect(gateway.sendPrintJob.mock.calls[0][1]).toMatchObject({
      filePath: SHEET,
      fileUrl: `https://files.test/${SHEET}`,
    });
  });

  it('the single processed photo, uploaded first, does not print', async () => {
    const { upload, job, order, gateway } = makeWorld();
    await upload('processed');
    expect(job.status).toBe('PROCESSING');
    expect(order.filePath).toBeNull();
    expect(gateway.dispatchIfPaid).not.toHaveBeenCalled();
  });

  it('the sheet upload that follows dispatches exactly once', async () => {
    const { upload, job, order, gateway } = makeWorld();
    await upload('processed');
    await upload('sheet');
    await upload('thumbnail');
    expect(job.status).toBe('READY');
    expect(order.filePath).toBe(job.sheetImagePath);
    expect(gateway.dispatchIfPaid).toHaveBeenCalledTimes(1);
    expect((gateway.dispatchIfPaid.mock.calls[0] as any[])[1]).toBe(job.sheetImagePath);
  });

  it.each(['PROCESSING', 'NEEDS_REVIEW', 'REJECTED', 'FAILED'])(
    'the shop PC recovery poll skips a %s photo',
    async (status) => {
      const { orders } = makeWorld({ status, sheetImagePath: SHEET }, { filePath: ORIGINAL });
      expect(await orders.getPendingOrders('kiosk-1')).toEqual([]);
    },
  );

  it('the recovery poll hands out the sheet for a ready photo', async () => {
    const { orders } = makeWorld(
      { status: 'READY', sheetImagePath: SHEET }, { filePath: ORIGINAL });
    const pending = await orders.getPendingOrders('kiosk-1');
    expect(pending.map((o: any) => o.filePath)).toEqual([SHEET]);
  });
});

describe('staff alert: paid photos that never got a sheet', () => {
  it('lists failed and long-unfinished paid jobs, scoped to the shop', async () => {
    const stuck = (id: string, status: string) => ({
      id, token: id, status, kioskId: 'kiosk-1', originalImagePath: ORIGINAL,
      order: { paymentStatus: 'COMPLETED', orderNumber: 1 },
    });
    const findMany = jest.fn(async ({ where }: any) =>
      where.status === 'NEEDS_REVIEW' ? [] : [stuck('a', 'FAILED'), stuck('b', 'PROCESSING')]);
    const photo = new PhotoStudioService(
      { photoJob: { findMany } } as any, {} as any, {} as any,
      { getSignedUrl: () => 'https://files.test/x' } as any);

    const res: any = await photo.listNeedsReview('kiosk-1');

    expect(res.stalled.map((j: any) => [j.token, j.status])).toEqual([
      ['a', 'FAILED'], ['b', 'PROCESSING'],
    ]);
    const where = findMany.mock.calls[1][0].where;
    expect(where.kioskId).toBe('kiosk-1');
    expect(where.order).toEqual({
      paymentStatus: 'COMPLETED', printStatus: { not: 'COMPLETED' },
    });
    expect(where.OR[0]).toEqual({ status: 'FAILED' });
    expect(where.OR[1].status).toBe('PROCESSING');
    const minutesAgo = (Date.now() - where.OR[1].updatedAt.lt.getTime()) / 60000;
    expect(Math.round(minutesAgo)).toBe(10);
  });
});
