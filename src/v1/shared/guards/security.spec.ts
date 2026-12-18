// Prisma client is generated at deploy time; stub it for unit tests.
jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  KioskStatus: {},
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE' },
}));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));

import { publicKiosk } from '../../modules/kiosk/kiosk.service';
import { timingSafeEqualStr } from './kiosk-auth.guard';
import {
  studioUnitPrice,
  clampCopies,
  storageFileUrl,
} from '../../modules/photo-studio/studio-pricing';
import { PaymentsService } from '../../modules/payments/payments.service';

describe('security hardening', () => {
  it('strips kiosk secrets from public responses', () => {
    const out: any = publicKiosk({
      deviceId: 'K1',
      apiSecret: 'secret',
      wifiPassword: 'pw',
      name: 'Shop',
    });
    expect(out.apiSecret).toBeUndefined();
    expect(out.wifiPassword).toBeUndefined();
    expect(out.name).toBe('Shop');
  });

  it('timing-safe compare', () => {
    expect(timingSafeEqualStr('abc', 'abc')).toBe(true);
    expect(timingSafeEqualStr('abc', 'abd')).toBe(false);
    expect(timingSafeEqualStr('abc', 'abcd')).toBe(false);
  });

  it('server-side studio pricing ignores client price', () => {
    expect(studioUnitPrice(20, 'passport')).toBe(20);
    expect(studioUnitPrice(20, '8_passport')).toBe(32);
    expect(studioUnitPrice(20, 'family_8r')).toBe(60);
    expect(studioUnitPrice(20, 'unknown-thing')).toBe(20);
    expect(clampCopies(0)).toBe(1);
    expect(clampCopies(9999)).toBe(100);
  });

  it('builds real fileUrl from storage path', () => {
    expect(storageFileUrl('photos/sheets/2026/sheet.jpg')).toContain(
      '/uploads/photos/sheets/2026/sheet.jpg',
    );
    expect(storageFileUrl(null)).toBeNull();
  });

  it('cash intent persists only a zero-amount marker; never paid/dispatch', async () => {
    const order = {
      id: 'o1',
      paymentStatus: 'PENDING',
      printStatus: 'WAITING_FOR_PAYMENT',
      totalAmount: 100,
      kioskId: 'K1',
    };
    const prisma: any = {
      order: { findUnique: jest.fn().mockResolvedValue(order), update: jest.fn() },
      // Payment path is fail-closed: shop row must be readable.
      kiosk: {
        findUnique: jest.fn().mockResolvedValue({
          deviceId: 'K1', paymentMethods: null, shopLocked: false,
        }),
      },
      payment: { create: jest.fn() },
    };
    const gateway: any = { sendPrintJob: jest.fn() };
    const svc = new PaymentsService(prisma, gateway);
    prisma.payment.create.mockResolvedValue({});
    const res: any = await svc.recordCashIntent('o1');
    expect(res.requiresOperatorConfirmation).toBe(true);
    // Marker row for the operator cash-pending list: amount 0, unique
    // txnId, and crucially no order status change / dispatch.
    expect(prisma.payment.create).toHaveBeenCalledWith({
      data: { orderId: 'o1', amount: 0, method: 'CASH', status: 'INITIATED',
        transactionId: 'CASH-INTENT-o1' },
    });
    expect(prisma.order.update).not.toHaveBeenCalled();
    expect(gateway.sendPrintJob).not.toHaveBeenCalled();
  });
});
