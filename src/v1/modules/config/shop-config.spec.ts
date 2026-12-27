jest.mock('../../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));
jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  KioskStatus: {},
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE' },
}));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));

import {
  applyPriceOverrides,
  parseLockedFeatures,
  selectPrinterForRole,
  validateLockedFeatures,
  validatePrinterRole,
  assertPaymentMethodEnabled,
  loadShopSettings,
  parsePaymentMethods,
  parsePriceOverrides,
  sanitizeSoftwareVersion,
  shopMethodFor,
  validatePaymentMethods,
  validatePriceOverrides,
} from './shop-config';
import { assertServiceEnabled, assertShopOrderAllowed, loadAppConfig, resolveAppConfig } from './app-config';
import { buildPricingTable } from './pricing';
import { ConfigService } from './config.service';
import { KioskService, publicKiosk } from '../kiosk/kiosk.service';
import { PaymentsService } from '../payments/payments.service';
import { printerAgentState, syncPrinters } from '../kiosk/printer-sync';

describe('shop price overrides: validate (admin) vs parse (read)', () => {
  it('accepts flat + design/document overrides, rounds to 2dp', () => {
    expect(
      validatePriceOverrides({
        bwPrice: 3,
        colorPrice: '8.555',
        photo4RPrice: 25,
        designPrices: { BANNER: 400 },
        documentPrices: { CV_RESUME: 80 },
      }),
    ).toEqual({
      bwPrice: 3,
      colorPrice: 8.56,
      photo4RPrice: 25,
      designPrices: { BANNER: 400 },
      documentPrices: { CV_RESUME: 80 },
    });
    expect(validatePriceOverrides(null)).toBeNull();
    expect(validatePriceOverrides({})).toEqual({});
  });

  it('rejects unknown keys, unknown types and non-positive prices', () => {
    expect(() => validatePriceOverrides({ discount: 10 })).toThrow(/discount/);
    expect(() =>
      validatePriceOverrides({ designPrices: { FLYER: 10 } }),
    ).toThrow(/FLYER/);
    expect(() =>
      validatePriceOverrides({ documentPrices: { PASSPORT: 10 } }),
    ).toThrow(/PASSPORT/);
    expect(() => validatePriceOverrides({ bwPrice: 0 })).toThrow(/bwPrice/);
    expect(() => validatePriceOverrides({ bwPrice: -5 })).toThrow(/bwPrice/);
    expect(() => validatePriceOverrides({ bwPrice: 'abc' })).toThrow(/bwPrice/);
    expect(() => validatePriceOverrides([])).toThrow();
    expect(() => validatePriceOverrides('x')).toThrow();
  });

  it('parse strips garbage from stored rows instead of throwing', () => {
    expect(
      parsePriceOverrides({
        bwPrice: 4,
        colorPrice: -1,
        photo4RPrice: 'x',
        designPrices: { BANNER: 350, FLYER: 9 },
        documentPrices: 'nope',
        extra: 1,
      }),
    ).toEqual({ bwPrice: 4, designPrices: { BANNER: 350 } });
    expect(parsePriceOverrides(null)).toEqual({});
    expect(parsePriceOverrides('junk')).toEqual({});
  });

  it('apply overrides onto resolved config without mutating global', () => {
    const global = resolveAppConfig({ bwPrice: 2, photo4RPrice: 20 });
    const shop = applyPriceOverrides(global, {
      bwPrice: 5,
      designPrices: { VISITING_CARD: 4 },
      documentPrices: { CV_RESUME: 90 },
    });
    expect(shop.bwPrice).toBe(5);
    expect(shop.photo4RPrice).toBe(20);
    expect(shop.designPrices.VISITING_CARD).toBe(4);
    expect(shop.visitingCard100).toBe(400);
    expect(shop.documentPrices.CV_RESUME).toBe(90);
    expect(global.bwPrice).toBe(2);
    expect(applyPriceOverrides(global, null)).toBe(global);
    expect(applyPriceOverrides(global, {})).toBe(global);
  });
});

describe('shop payment methods', () => {
  it('defaults to all four; stored garbage also means all', () => {
    const all = ['CASH', 'BKASH', 'NAGAD', 'CARD'];
    expect(parsePaymentMethods(null)).toEqual(all);
    expect(parsePaymentMethods(undefined)).toEqual(all);
    expect(parsePaymentMethods([])).toEqual(all);
    expect(parsePaymentMethods(['bogus'])).toEqual(all);
    expect(parsePaymentMethods(['bkash', 'CASH', 'bkash'])).toEqual([
      'CASH',
      'BKASH',
    ]);
  });

  it('validate: subset ok, empty/unknown rejected, null resets', () => {
    expect(validatePaymentMethods(['nagad', 'CASH'])).toEqual([
      'CASH',
      'NAGAD',
    ]);
    expect(validatePaymentMethods(null)).toBeNull();
    expect(() => validatePaymentMethods([])).toThrow(/at least one/);
    expect(() => validatePaymentMethods(['ROCKET'])).toThrow(/ROCKET/);
    expect(() => validatePaymentMethods('CASH')).toThrow();
  });

  it('CARD gates STRIPE + SSLCOMMERZ; BKASH/NAGAD/CASH gate themselves', () => {
    expect(shopMethodFor('STRIPE')).toBe('CARD');
    expect(shopMethodFor('sslcommerz')).toBe('CARD');
    expect(shopMethodFor('CARD')).toBe('CARD');
    expect(shopMethodFor('BKASH')).toBe('BKASH');
    expect(shopMethodFor('whatever')).toBeNull();

    const cashOnly = ['CASH'];
    expect(() => assertPaymentMethodEnabled(cashOnly, 'CASH')).not.toThrow();
    for (const method of ['BKASH', 'NAGAD', 'STRIPE', 'SSLCOMMERZ', 'CARD']) {
      try {
        assertPaymentMethodEnabled(cashOnly, method);
        throw new Error('should have thrown');
      } catch (err: any) {
        expect(err.getResponse().code).toBe('PAYMENT_METHOD_DISABLED');
        expect(err.getResponse().paymentMethods).toEqual(['CASH']);
      }
    }
    // No restriction stored -> everything allowed.
    expect(() => assertPaymentMethodEnabled(null, 'BKASH')).not.toThrow();
  });

  it('sanitizeSoftwareVersion keeps printable versions only', () => {
    expect(sanitizeSoftwareVersion(' 1.4.2 ')).toBe('1.4.2');
    expect(sanitizeSoftwareVersion('agent 2.0-beta+3')).toBe('agent 2.0-beta+3');
    expect(sanitizeSoftwareVersion('<script>')).toBeUndefined();
    expect(sanitizeSoftwareVersion(42)).toBeUndefined();
    expect(sanitizeSoftwareVersion('')).toBeUndefined();
  });
});

describe('loadAppConfig / pricing with a shop', () => {
  const prismaWithShop = (shop: any) =>
    ({
      config: {
        findFirst: async () => ({ bwPrice: 2, colorPrice: 5, photo4RPrice: 20 }),
      },
      kiosk: {
        findUnique: async ({ where }: any) =>
          where.deviceId === shop?.deviceId ? shop : null,
      },
    }) as any;

  it('applies shop overrides only when kiosk id is given', async () => {
    const prisma = prismaWithShop({
      deviceId: 'shop-1',
      name: 'Shop One',
      priceOverrides: { bwPrice: 6, documentPrices: { GENERAL_TYPING: 45 } },
      paymentMethods: ['CASH', 'BKASH'],
    });
    const global = await loadAppConfig(prisma);
    expect(global.bwPrice).toBe(2);
    const shop = await loadAppConfig(prisma, 'shop-1');
    expect(shop.bwPrice).toBe(6);
    expect(shop.colorPrice).toBe(5);
    expect(shop.documentPrices.GENERAL_TYPING).toBe(45);
    // Unknown shop falls back to global, never throws.
    expect((await loadAppConfig(prisma, 'nope')).bwPrice).toBe(2);
    expect(await loadShopSettings(prisma, 'nope')).toBeNull();
  });

  it('pricing table reflects shop overrides', () => {
    const table = buildPricingTable({ bwPrice: 2, photo4RPrice: 20 } as any, {
      bwPrice: 7,
      photo4RPrice: 30,
    });
    expect(table.print.bwPerPage).toBe(7);
    expect(table.photo.base4RPrice).toBe(30);
    expect(table.basePrices.bwPrice).toBe(7);
  });

  it('GET pricing service: global vs shop vs unknown shop', async () => {
    const svc = new ConfigService(
      prismaWithShop({
        deviceId: 'shop-1',
        name: 'Shop One',
        priceOverrides: { bwPrice: 6 },
        paymentMethods: ['CASH'],
      }),
    );
    const global: any = await svc.pricing();
    expect(global.print.bwPerPage).toBe(2);
    expect(global.paymentMethods).toEqual(['CASH', 'BKASH', 'NAGAD', 'CARD']);
    expect(global.kiosk).toBeNull();

    const shop: any = await svc.pricing('shop-1');
    expect(shop.print.bwPerPage).toBe(6);
    expect(shop.paymentMethods).toEqual(['CASH']);
    expect(shop.kiosk).toEqual({ deviceId: 'shop-1', name: 'Shop One' });
    expect(shop.priceOverrides).toEqual({ bwPrice: 6 });

    await expect(svc.pricing('ghost')).rejects.toMatchObject({
      response: { code: 'KIOSK_NOT_FOUND' },
    });
  });
});

describe('admin shop-settings + publicKiosk + heartbeat version', () => {
  function kioskService(row: any) {
    const prisma: any = {
      kiosk: {
        findUnique: jest.fn().mockResolvedValue(row),
        update: jest.fn(async ({ data }: any) => ({ ...row, ...data })),
      },
    };
    return { svc: new KioskService(prisma), prisma };
  }

  it('publicKiosk strips secrets, normalizes overrides/methods', () => {
    const out: any = publicKiosk({
      deviceId: 's1',
      apiSecret: 'secret',
      wifiPassword: 'pw',
      priceOverrides: { bwPrice: 4, junk: 1 },
      paymentMethods: ['bkash'],
    });
    expect(out.apiSecret).toBeUndefined();
    expect(out.wifiPassword).toBeUndefined();
    expect(out.priceOverrides).toEqual({ bwPrice: 4 });
    expect(out.paymentMethods).toEqual(['BKASH']);
    const plain: any = publicKiosk({ deviceId: 's2' });
    expect(plain.priceOverrides).toBeNull();
    expect(plain.paymentMethods).toEqual(['CASH', 'BKASH', 'NAGAD', 'CARD']);
    expect(plain.softwareVersion).toBeNull();
  });

  it('updateShopSettings validates and persists; null resets', async () => {
    const { svc, prisma } = kioskService({ deviceId: 's1', name: 'S' });
    const out: any = await svc.updateShopSettings('s1', {
      priceOverrides: { colorPrice: 9 },
      paymentMethods: ['cash', 'card'],
    });
    expect(prisma.kiosk.update).toHaveBeenCalledWith({
      where: { deviceId: 's1' },
      data: {
        priceOverrides: { colorPrice: 9 },
        paymentMethods: ['CASH', 'CARD'],
      },
    });
    expect(out.paymentMethods).toEqual(['CASH', 'CARD']);

    await svc.updateShopSettings('s1', { priceOverrides: null });
    expect(prisma.kiosk.update).toHaveBeenLastCalledWith({
      where: { deviceId: 's1' },
      data: { priceOverrides: null },
    });

    await expect(
      svc.updateShopSettings('s1', { paymentMethods: [] }),
    ).rejects.toThrow(/at least one/);
    await expect(svc.updateShopSettings('s1', {})).rejects.toThrow(
      /Nothing to update/,
    );
    await expect(
      svc.updateShopSettings('s1', { priceOverrides: { bwPrice: 0 } }),
    ).rejects.toThrow(/bwPrice/);
  });

  it('updateShopSettings 404s for an unknown shop', async () => {
    const { svc } = kioskService(null);
    await expect(
      svc.updateShopSettings('ghost', { paymentMethods: ['CASH'] }),
    ).rejects.toThrow(/not found/i);
  });

  it('heartbeat stores softwareVersion; forced-offline stays offline', async () => {
    const { svc, prisma } = kioskService({
      deviceId: 's1',
      status: 'ONLINE',
      softwareVersion: '1.0.0',
    });
    await svc.updateHeartbeat('s1', { softwareVersion: '1.2.0' });
    expect(prisma.kiosk.update.mock.calls[0][0].data).toMatchObject({
      status: 'ONLINE',
      softwareVersion: '1.2.0',
    });

    const offline = kioskService({
      deviceId: 's1',
      status: 'OFFLINE',
      softwareVersion: '1.0.0',
    });
    const out: any = await offline.svc.updateHeartbeat('s1', {
      softwareVersion: '1.2.0',
    });
    expect(out.status).toBe('OFFLINE');
    expect(offline.prisma.kiosk.update.mock.calls[0][0].data).toEqual({
      softwareVersion: '1.2.0',
    });
  });
});

describe('payments respect shop payment methods', () => {
  function paymentsService(paymentMethods: any) {
    const order = {
      id: 'order-1',
      paymentStatus: 'PENDING',
      printStatus: 'WAITING_FOR_PAYMENT',
      totalAmount: 100,
      kioskId: 'K1',
      serviceType: 'GENERAL_PRINT',
    };
    const prisma: any = {
      order: { findUnique: jest.fn().mockResolvedValue(order) },
      payment: { create: jest.fn().mockResolvedValue({}) },
      kiosk: {
        findUnique: jest.fn().mockResolvedValue({ paymentMethods }),
      },
    };
    const gateway: any = { sendPrintJob: jest.fn(() => true) };
    return { svc: new PaymentsService(prisma, gateway), prisma };
  }

  it('cash intent rejected when shop disabled cash', async () => {
    const { svc, prisma } = paymentsService(['BKASH']);
    await expect(svc.recordCashIntent('order-1')).rejects.toMatchObject({
      response: { code: 'PAYMENT_METHOD_DISABLED', shopMethod: 'CASH' },
    });
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it('cash intent allowed when cash enabled / unrestricted', async () => {
    const { svc } = paymentsService(['CASH']);
    expect((await svc.recordCashIntent('order-1')).success).toBe(true);
    const open = paymentsService(null);
    expect((await open.svc.recordCashIntent('order-1')).success).toBe(true);
  });

  it('initPayment: BKASH/NAGAD/STRIPE/SSLCOMMERZ/CARD gated by shop', async () => {
    const { svc } = paymentsService(['CASH']);
    for (const method of ['BKASH', 'NAGAD', 'STRIPE', 'SSLCOMMERZ', 'CARD']) {
      await expect(svc.initPayment('order-1', method)).rejects.toMatchObject({
        response: { code: 'PAYMENT_METHOD_DISABLED' },
      });
    }
  });

  it('initPayment passes the gate when the method is enabled', async () => {
    // BKASH enabled but gateway not configured in test env: honest
    // not-configured response, not PAYMENT_METHOD_DISABLED.
    const { svc } = paymentsService(['BKASH', 'CARD']);
    const res: any = await svc.initPayment('order-1', 'BKASH');
    expect(res.success).toBe(false);
    expect(res.code).not.toBe('PAYMENT_METHOD_DISABLED');
  });
});

describe('admin locks: parse/validate + enforcement', () => {
  it('lockedFeatures aliases normalized, unknown rejected', () => {
    expect(parseLockedFeatures(['photo', 'documentPrint', 'junk'])).toEqual([
      'photo',
      'upload',
    ]);
    expect(validateLockedFeatures(['templates', 'reprint'])).toEqual([
      'templates',
      'reprint',
    ]);
    expect(validateLockedFeatures(null)).toBeNull();
    expect(validateLockedFeatures([])).toEqual([]);
    expect(() => validateLockedFeatures(['billing'])).toThrow(/billing/);
    expect(() => validateLockedFeatures('photo')).toThrow();
  });

  const prismaWithLocks = (locks: any) =>
    ({
      config: { findFirst: async () => ({}) },
      kiosk: {
        findUnique: async ({ where }: any) =>
          where.deviceId === 'shop-1'
            ? { id: 'uuid-1', deviceId: 'shop-1', name: 'S', ...locks }
            : null,
      },
      printer: { findMany: async () => [] },
    }) as any;

  it('shopLocked blocks every service with 403 SHOP_LOCKED', async () => {
    const prisma = prismaWithLocks({ shopLocked: true });
    await expect(
      assertServiceEnabled(prisma, 'photo', 'shop-1'),
    ).rejects.toMatchObject({ response: { code: 'SHOP_LOCKED' } });
    await expect(
      assertServiceEnabled(prisma, 'upload', 'shop-1'),
    ).rejects.toMatchObject({ response: { code: 'SHOP_LOCKED' } });
    await expect(
      assertShopOrderAllowed(prisma, 'shop-1', 'reprint'),
    ).rejects.toMatchObject({ response: { code: 'SHOP_LOCKED' } });
  });

  it('lockedFeatures blocks only that feature for that shop', async () => {
    const prisma = prismaWithLocks({ lockedFeatures: ['design', 'reprint'] });
    await expect(
      assertServiceEnabled(prisma, 'design', 'shop-1'),
    ).rejects.toMatchObject({
      response: { code: 'FEATURE_LOCKED', service: 'design' },
    });
    await expect(
      assertShopOrderAllowed(prisma, 'shop-1', 'reprint'),
    ).rejects.toMatchObject({ response: { code: 'FEATURE_LOCKED' } });
    const ok = await assertServiceEnabled(prisma, 'photo', 'shop-1');
    expect(ok.services.photo).toBe(true);
  });

  it('pricing?kiosk= carries contract lock names + printerRoles', async () => {
    const prisma: any = {
      config: { findFirst: async () => ({ bwPrice: 2 }) },
      kiosk: {
        findUnique: async ({ where }: any) =>
          where.deviceId === 'shop-1'
            ? {
                id: 'uuid-1',
                deviceId: 'shop-1',
                name: 'Shop One',
                priceOverrides: null,
                paymentMethods: ['CASH'],
                shopLocked: true,
                lockedFeatures: ['photo'],
                priceEditLocked: true,
                paymentEditLocked: false,
              }
            : null,
      },
      printer: {
        findMany: async () => [
          { role: 'photo', windowsName: 'Canon PIXMA' },
          { role: 'bw', windowsName: 'HP LaserJet' },
        ],
      },
    };
    const svc = new ConfigService(prisma);
    const shop: any = await svc.pricing('shop-1');
    expect(shop.shopLocked).toBe(true);
    expect(shop.lockedFeatures).toEqual(['photo']);
    expect(shop.priceLocked).toBe(true);
    expect(shop.paymentLocked).toBe(false);
    expect(shop.printerRoles).toEqual({
      photo: 'Canon PIXMA',
      PHOTO: 'Canon PIXMA',
      bw: 'HP LaserJet',
      BW: 'HP LaserJet',
    });
    expect(shop.shop).toMatchObject({
      deviceId: 'shop-1',
      name: 'Shop One',
      locked: true,
      lockedFeatures: ['photo'],
      priceLocked: true,
      paymentLocked: false,
    });
    expect(shop.shop.featureLocks.photo).toBe(true);
    expect(shop.shop.featureLocks.template).toBe(false);
    const global: any = await svc.pricing();
    expect(global.shopLocked).toBe(false);
    expect(global.lockedFeatures).toEqual([]);
    expect(global.priceLocked).toBe(false);
    expect(global.paymentLocked).toBe(false);
    expect(global.printerRoles).toEqual({});
    expect(global.shop).toBeNull();
  });

  it('payment init + cash intent blocked when shop locked', async () => {
    const order = {
      id: 'order-1',
      paymentStatus: 'PENDING',
      printStatus: 'WAITING_FOR_PAYMENT',
      totalAmount: 100,
      kioskId: 'K1',
      serviceType: 'GENERAL_PRINT',
    };
    const prisma: any = {
      order: { findUnique: jest.fn().mockResolvedValue(order) },
      payment: { create: jest.fn().mockResolvedValue({}) },
      kiosk: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ paymentMethods: null, shopLocked: true }),
      },
    };
    const svc = new PaymentsService(prisma, { sendPrintJob: jest.fn() } as any);
    await expect(svc.initPayment('order-1', 'BKASH')).rejects.toMatchObject({
      response: { code: 'SHOP_LOCKED' },
    });
    await expect(svc.recordCashIntent('order-1')).rejects.toMatchObject({
      response: { code: 'SHOP_LOCKED' },
    });
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });
});

describe('edit locks: admin always, shop itself blocked', () => {
  function svcWithLocks(locks: any) {
    const row = { deviceId: 's1', name: 'S', ...locks };
    const prisma: any = {
      kiosk: {
        findUnique: jest.fn().mockResolvedValue(row),
        update: jest.fn(async ({ data }: any) => ({ ...row, ...data })),
      },
    };
    return { svc: new KioskService(prisma), prisma };
  }

  it('price/payment edit locks reject non-admin per field', async () => {
    const { svc } = svcWithLocks({
      priceEditLocked: true,
      paymentEditLocked: false,
    });
    await expect(
      svc.updateShopSettings('s1', { priceOverrides: { bwPrice: 9 } }),
    ).rejects.toMatchObject({ response: { code: 'PRICE_EDIT_LOCKED' } });
    // Payment edit still open for the shop.
    const out: any = await svc.updateShopSettings('s1', {
      paymentMethods: ['CASH'],
    });
    expect(out.paymentMethods).toEqual(['CASH']);
    // Admin bypasses both locks.
    const adminOut: any = await svc.updateShopSettings(
      's1',
      { priceOverrides: { bwPrice: 9 } },
      { isAdmin: true },
    );
    expect(adminOut.priceOverrides).toEqual({ bwPrice: 9 });
  });

  it('updateLocks validates booleans + features', async () => {
    const { svc, prisma } = svcWithLocks({});
    const out: any = await svc.updateLocks('s1', {
      shopLocked: true,
      lockedFeatures: ['photo', 'documentPrint'],
      priceEditLocked: true,
    });
    expect(prisma.kiosk.update).toHaveBeenCalledWith({
      where: { deviceId: 's1' },
      data: {
        shopLocked: true,
        lockedFeatures: ['photo', 'upload'],
        priceEditLocked: true,
      },
    });
    expect(out.locks.shopLocked).toBe(true);
    await expect(svc.updateLocks('s1', { shopLocked: 'yes' })).rejects.toThrow(
      /true or false/,
    );
    await expect(svc.updateLocks('s1', {})).rejects.toThrow(/Nothing/);
    // Canonical frontend body: featureLocks object (template singular).
    const canonical: any = await svc.updateLocks('s1', {
      shopLocked: false,
      featureLocks: {
        photo: true,
        upload: false,
        design: true,
        document: false,
        template: true,
        reprint: false,
      },
      priceEditLocked: true,
      paymentEditLocked: true,
    });
    expect(prisma.kiosk.update).toHaveBeenLastCalledWith({
      where: { deviceId: 's1' },
      data: {
        shopLocked: false,
        priceEditLocked: true,
        paymentEditLocked: true,
        lockedFeatures: ['photo', 'design', 'templates'],
      },
    });
    expect(canonical.featureLocks).toMatchObject({
      photo: true,
      template: true,
      upload: false,
    });
    await expect(
      svc.updateLocks('s1', { featureLocks: { billing: true } }),
    ).rejects.toThrow(/billing/);
  });
});

describe('printer routing + agent sync contract', () => {
  const monoDefault = { windowsName: 'MONO', isDefault: true, supportsColor: false, supportsBW: true };
  const colour = { windowsName: 'COLOUR', supportsColor: true, supportsBW: true };

  it('sends a colour job to the colour printer, not the B&W default', () => {
    expect(selectPrinterForRole([monoDefault, colour], 'upload', true).windowsName).toBe('COLOUR');
    expect(selectPrinterForRole([monoDefault, colour], 'upload', false).windowsName).toBe('MONO');
  });

  it('a role or default never overrides colour capability', () => {
    const monoUpload = { ...monoDefault, windowsName: 'MONO-UP', role: 'upload' };
    expect(selectPrinterForRole([monoUpload, colour], 'upload', true).windowsName).toBe('COLOUR');
    const monoGeneral = { ...monoDefault, windowsName: 'MONO-GEN', role: 'general' };
    expect(selectPrinterForRole([monoGeneral, colour], null, true).windowsName).toBe('COLOUR');
  });

  it('still picks a printer when none reports colour', () => {
    expect(selectPrinterForRole([monoDefault], 'upload', true).windowsName).toBe('MONO');
  });

  it('validatePrinterRole + selectPrinterForRole precedence', () => {
    expect(validatePrinterRole('photo')).toBe('photo');
    expect(validatePrinterRole('PHOTO')).toBe('photo');
    expect(validatePrinterRole('AUTO')).toBe('auto');
    expect(validatePrinterRole('TEMPLATE')).toBe('template');
    expect(validatePrinterRole(null)).toBeNull();
    expect(() => validatePrinterRole('poster')).toThrow(/role/);
    const printers = [
      { windowsName: 'BW1', supportsBW: true, supportsColor: false, isActive: true },
      { windowsName: 'PHOTO1', role: 'photo', supportsColor: true, isActive: true },
      { windowsName: 'DEF1', isDefault: true, supportsColor: true, isActive: true },
      { windowsName: 'OFF1', role: 'bw', isActive: false },
    ];
    expect(selectPrinterForRole(printers, 'photo', true).windowsName).toBe('PHOTO1');
    // No active bw-role printer (OFF1 inactive) -> admin default.
    expect(selectPrinterForRole(printers, 'bw', false).windowsName).toBe('DEF1');
    expect(selectPrinterForRole([], 'bw', false)).toBeNull();
  });

  it('printerAgentState maps contract fields + aliases', () => {
    const state: any = printerAgentState({
      windowsName: 'Canon',
      status: 'ONLINE',
      isColor: true,
      paperSizes: ['A4', '4R', 42],
      isDefault: true,
      queueCount: 3,
      driverName: 'Canon Driver',
      portName: 'USB001',
      capabilities: { color: true, duplex: false, junk: { nested: 1 } },
    });
    expect(state).toMatchObject({
      supportsColor: true,
      supportsBW: true,
      status: 'ONLINE',
      paperSizes: ['A4', '4R'],
      agentDefault: true,
      queueCount: 3,
      driverName: 'Canon Driver',
      portName: 'USB001',
      capabilities: { color: true, duplex: false },
    });
  });

  it('syncPrinters adopts agent role/default only into empty slots', async () => {
    const upserts: any[] = [];
    const prisma: any = {
      printer: {
        findMany: async () => [
          { id: 'p1', windowsName: 'HP', role: 'bw', isDefault: true },
        ],
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        upsert: jest.fn(async (args: any) => upserts.push(args)),
      },
    };
    const count = await syncPrinters(prisma, 'uuid-1', [
      { windowsName: 'HP', isColor: false, role: 'color', isDefault: false },
      { windowsName: 'Canon', isColor: true, role: 'photo', isDefault: true },
    ]);
    expect(count).toBe(2);
    // Existing HP keeps admin role bw (agent color not adopted) and
    // Canon does not steal the admin default.
    expect(upserts[0].update.role).toBeUndefined();
    expect(upserts[0].update.isDefault).toBeUndefined();
    expect(upserts[1].create.role).toBe('photo');
    expect(upserts[1].create.agentDefault).toBe(true);
    expect(upserts[1].create.isDefault).toBeUndefined();
  });

  it('admin printer update: one default / one per role', async () => {
    const printer = { id: 'p2', windowsName: 'Canon', kioskId: 'uuid-1' };
    const prisma: any = {
      kiosk: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'uuid-1', deviceId: 's1', name: 'S' }),
      },
      printer: {
        findFirst: jest.fn().mockResolvedValue(printer),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(async ({ data }: any) => ({ ...printer, ...data })),
      },
    };
    const svc = new KioskService(prisma);
    const out: any = await svc.updatePrinter('s1', 'Canon', {
      isDefault: true,
      role: 'photo',
    });
    expect(out.isDefault).toBe(true);
    expect(out.role).toBe('PHOTO');
    expect(prisma.printer.updateMany).toHaveBeenCalledWith({
      where: { kioskId: 'uuid-1', id: { not: 'p2' } },
      data: { isDefault: false },
    });
    expect(prisma.printer.updateMany).toHaveBeenCalledWith({
      where: { kioskId: 'uuid-1', id: { not: 'p2' }, role: 'photo' },
      data: { role: null },
    });
    await expect(
      svc.updatePrinter('s1', 'Canon', { role: 'poster' }),
    ).rejects.toThrow(/role/);
  });

  it('agent PATCH printers service: sync + version + printerRoles', async () => {
    const stored = [
      {
        id: 'p1',
        windowsName: 'Canon',
        displayName: 'Canon',
        role: 'photo',
        isDefault: true,
        isActive: true,
        supportsColor: true,
      },
    ];
    const prisma: any = {
      kiosk: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'uuid-1',
          deviceId: 's1',
          name: 'S',
          softwareVersion: '1.0.0',
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      printer: {
        findMany: jest.fn(async (args: any) =>
          args.select ? stored : stored,
        ),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        upsert: jest.fn().mockResolvedValue({}),
      },
    };
    const svc = new KioskService(prisma);
    const out: any = await svc.syncPrintersFromAgent('s1', {
      printers: [
        {
          windowsName: 'Canon',
          displayName: 'Canon',
          status: 'ONLINE',
          isColor: true,
          paperSizes: ['4R'],
          isDefault: true,
          queueCount: 0,
          driverName: 'Canon',
          portName: 'USB001',
          role: 'photo',
          capabilities: { color: true },
        },
      ],
      softwareVersion: '2.0.0',
    });
    expect(out.synced).toBe(1);
    expect(out.softwareVersion).toBe('2.0.0');
    expect(out.printerRoles).toEqual({ photo: 'Canon', PHOTO: 'Canon' });
    expect(prisma.kiosk.update.mock.calls[0][0].data).toMatchObject({
      softwareVersion: '2.0.0',
    });
    await expect(
      svc.syncPrintersFromAgent('s1', { softwareVersion: '2.0.0' }),
    ).rejects.toThrow(/printers/);
  });

  it('shop activity maps orders across service types', async () => {
    const prisma: any = {
      kiosk: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'uuid-1', deviceId: 's1', name: 'S' }),
      },
      order: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'o1',
            orderNumber: 7,
            serviceType: 'PHOTO_STUDIO',
            paymentStatus: 'COMPLETED',
            printStatus: 'COMPLETED',
            totalAmount: 40,
            paidAmount: 40,
            copyCount: 1,
            paperSize: '4R',
            isColor: true,
            userPhone: '01712345678',
            createdAt: new Date('2026-12-18T05:00:00Z'),
            updatedAt: new Date('2026-12-18T05:05:00Z'),
            photoJob: { token: 'PH-1', status: 'COMPLETED' },
            customer: { name: 'Rahim', phone: '01712345678' },
          },
        ]),
      },
    };
    const svc = new KioskService(prisma);
    const out: any = await svc.shopActivity('s1', 10);
    expect(out.count).toBe(1);
    expect(out.activity[0]).toMatchObject({
      orderId: 'o1',
      token: 'PH-1',
      serviceType: 'PHOTO_STUDIO',
      jobStatus: 'COMPLETED',
      phoneLast4: '5678',
    });
    expect(prisma.order.findMany.mock.calls[0][0].take).toBe(10);
  });
});
