import 'reflect-metadata';

// Prisma client is generated on a networked machine; stub the modules
// that pull it in so the review logic itself is what runs here.
jest.mock('@prisma/client', () => ({
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE', PLAIN: 'PLAIN' },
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

import { ConflictException, ForbiddenException } from '@nestjs/common';
import { PhotoStudioService } from './photo-studio.service';
import { buildPricingTable } from '../config/pricing';
import { studioUnitPrice } from './studio-pricing';
import {
  designChargedTotal, documentTotal,
} from '../design-studio/design-pricing';

/** In-memory prisma double honouring conditional updateMany semantics. */
function makeService(opts: { paymentStatus?: string; status?: string; printStatus?: string } = {}) {
  const job: any = {
    id: 'job-1', token: 'PH-TEST-1', status: opts.status ?? 'NEEDS_REVIEW',
    kioskId: 'kiosk-1', orderId: 'order-1', govtPreset: 'passport',
    layoutPreset: '4_passport', copyCount: 2, unitPrice: 20, totalAmount: 40,
    paperType: 'GLOSSY', printerName: null,
    originalImagePath: 'photos/originals/a.jpg',
    processedImagePath: 'photos/processed/a.png',
    sheetImagePath: 'photos/sheets/a.jpg', thumbnailPath: null,
    customer: { name: 'Test', phone: '01712345678' },
    createdAt: new Date(), updatedAt: new Date(),
  };
  const order: any = {
    id: 'order-1', orderNumber: 7, kioskId: 'kiosk-1',
    paymentStatus: opts.paymentStatus ?? 'COMPLETED',
    printStatus: opts.printStatus ?? 'QUEUED', totalAmount: 40, copyCount: 2,
    paperSize: '4R', fileName: 'a.jpg', filePath: job.originalImagePath,
    pageCount: 1, orientation: 'portrait', fitMode: 'fit',
  };
  job.order = order;
  const printJobs: any[] = [];
  const prisma: any = {
    photoJob: {
      findUnique: jest.fn(async () => ({ ...job, order })),
      findMany: jest.fn(async ({ where }: any) =>
        job.status === where.status &&
        (!where.kioskId || where.kioskId === job.kioskId)
          ? [{ ...job, order }] : []),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (job.id === where.id && job.status === where.status) {
          job.status = data.status;
          return { count: 1 };
        }
        return { count: 0 };
      }),
    },
    order: {
      findUnique: jest.fn(async () => order),
      update: jest.fn(async ({ data }: any) => Object.assign(order, data)),
    },
    kiosk: {
      findUnique: jest.fn(async () => ({
        deviceId: 'kiosk-1',
        printers: [{ windowsName: 'ColorPrinter', supportsColor: true }],
      })),
    },
    printJob: {
      create: jest.fn(async ({ data }: any) => { printJobs.push(data); return data; }),
    },
  };
  const gateway: any = { sendPrintJob: jest.fn(() => true), emitToKiosk: jest.fn() };
  const storage: any = {
    getSignedUrl: jest.fn((key: string) => `https://files.test/${key}?sig=x`),
  };
  const service = new PhotoStudioService(prisma, gateway, {} as any, storage);
  return { service, job, order, gateway, printJobs, prisma };
}

describe('operator review: approve idempotency', () => {
  it('paid job: first approve dispatches once, second is a no-op', async () => {
    const { service, gateway, printJobs, job } = makeService();
    const first = await service.approveReviewJob('job-1');
    expect(first).toMatchObject({ success: true, alreadyApproved: false, dispatched: true });
    expect(job.status).toBe('READY');
    expect(gateway.sendPrintJob).toHaveBeenCalledTimes(1);
    expect(gateway.sendPrintJob.mock.calls[0][1]).toMatchObject({
      orderId: 'order-1', copyCount: 2, paperSize: '4R',
      targetPrinter: 'ColorPrinter', token: 'PH-TEST-1',
    });
    expect(printJobs).toHaveLength(1);

    const second = await service.approveReviewJob('job-1');
    expect(second).toMatchObject({ success: true, alreadyApproved: true, dispatched: false });
    expect(gateway.sendPrintJob).toHaveBeenCalledTimes(1);
    expect(printJobs).toHaveLength(1);
  });

  it('concurrent approves dispatch exactly once', async () => {
    const { service, gateway } = makeService();
    const results = await Promise.all([
      service.approveReviewJob('job-1'),
      service.approveReviewJob('job-1'),
    ]);
    expect(results.filter((r) => r.dispatched)).toHaveLength(1);
    expect(gateway.sendPrintJob).toHaveBeenCalledTimes(1);
  });

  it('already-printed paid order: approve does not print a second copy', async () => {
    const { service, gateway } = makeService({ printStatus: 'COMPLETED' });
    const res = await service.approveReviewJob('job-1');
    expect(res).toMatchObject({ dispatched: false, alreadyPrinted: true });
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('unpaid job: approve only marks READY, no dispatch', async () => {
    const { service, gateway, job } = makeService({ paymentStatus: 'PENDING' });
    const res = await service.approveReviewJob('job-1');
    expect(res).toMatchObject({ dispatched: false, awaitingPayment: true });
    expect(job.status).toBe('READY');
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('offline kiosk: still queued once, second approve does not re-queue', async () => {
    const { service, gateway, printJobs } = makeService();
    gateway.sendPrintJob.mockReturnValue(false);
    const first = await service.approveReviewJob('job-1');
    expect(first).toMatchObject({ dispatched: false, queued: true });
    await service.approveReviewJob('job-1');
    expect(printJobs).toHaveLength(1);
  });
});

describe('operator review: reject + scope + list', () => {
  it('reject is terminal + idempotent, flags refund when paid', async () => {
    const { service, job, order } = makeService();
    const first = await service.rejectReviewJob('job-1', undefined, 'hair edge bad');
    expect(first).toMatchObject({ status: 'REJECTED', refundRequired: true });
    expect(order.printStatus).toBe('FAILED');
    const second = await service.rejectReviewJob('job-1');
    expect(second).toMatchObject({ alreadyRejected: true });
    await expect(service.approveReviewJob('job-1'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(job.status).toBe('REJECTED');
  });

  it('approve of a PROCESSING job conflicts instead of dispatching', async () => {
    const { service, gateway } = makeService({ status: 'PROCESSING' });
    await expect(service.approveReviewJob('job-1'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });

  it('kiosk scope: other kiosk cannot list or approve', async () => {
    const { service } = makeService();
    expect((await service.listNeedsReview('kiosk-2')).count).toBe(0);
    expect((await service.listNeedsReview('kiosk-1')).count).toBe(1);
    await expect(service.approveReviewJob('job-1', 'kiosk-2'))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('list returns signed previews, never raw paths', async () => {
    const { service } = makeService();
    const { jobs } = await service.listNeedsReview();
    expect(jobs[0].previewUrl).toContain('https://files.test/photos/sheets/a.jpg');
    expect(jobs[0]).not.toHaveProperty('sheetImagePath');
    expect(jobs[0]).toMatchObject({
      token: 'PH-TEST-1', paymentStatus: 'COMPLETED', totalAmount: 40,
    });
  });
});

describe('pricing table equals charged prices', () => {
  it('photo presets derive from Config base via studioUnitPrice', () => {
    const t = buildPricingTable({ bwPrice: 3, colorPrice: 8, photo4RPrice: 25 });
    expect(t.print).toEqual({ bwPerPage: 3, colorPerPage: 8 });
    expect(t.photo.base4RPrice).toBe(25);
    expect(t.photo.presets.passport.unitPrice).toBe(studioUnitPrice(25, 'passport', '4R'));
    expect(t.photo.presets.stamp.unitPrice).toBe(15);
    expect(t.photo.presets.frame_8x10.unitPrice).toBe(75);
    expect(t.photo.presets.us_visa.unitPrice).toBe(30);
  });

  it('design/document match designTotal/documentTotal at charged paper', () => {
    const t = buildPricingTable(null);
    // Banner charges A3 paper: display must be 600, not the A4 300.
    expect(t.design.BANNER.unitPrice).toBe(600);
    expect(t.design.BANNER.paperSize).toBe('A3');
    expect(t.design.VISITING_CARD).toMatchObject({
      unitPrice: 2.5, minQuantity: 100, minTotal: 250,
    });
    expect(t.design.CASH_MEMO.minTotal)
      .toBe(designChargedTotal('CASH_MEMO', 50).totalAmount);
    expect(t.document.CV_RESUME.unitPricePerPage)
      .toBe(documentTotal('CV_RESUME', 1, 1, false).unitPrice);
    expect(t.document.CV_RESUME.colorUnitPricePerPage).toBe(75);
    expect(t.document.LEGAL_DEED.unitPricePerPage).toBe(200);
    expect(t.currency).toBe('BDT');
  });

  it('missing/invalid config falls back to charging defaults', () => {
    const t = buildPricingTable({ bwPrice: 0, colorPrice: -1, photo4RPrice: null });
    expect(t.print).toEqual({ bwPerPage: 2, colorPerPage: 5 });
    expect(t.photo.base4RPrice).toBe(20);
  });
});
