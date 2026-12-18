jest.mock('../../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

import {
  assertServiceEnabled,
  isSuitRequested,
  resolveAppConfig,
  seedConfigData,
} from './app-config';
import { buildPricingTable } from './pricing';
import { ConfigService } from './config.service';

describe('app config (DB prices / services / banner)', () => {
  it('defaults: suit OFF, other services ON, known base prices', () => {
    const r = resolveAppConfig(null);
    expect(r.services).toEqual({
      photo: true,
      upload: true,
      design: true,
      document: true,
      templates: true,
      suit: false,
    });
    expect(r.designPrices.VISITING_CARD).toBe(2.5);
    expect(r.documentPrices.CV_RESUME).toBe(50);
    expect(r.banner).toEqual({ title: '', text: '', active: false });
  });

  it('DB row wins over defaults for every price/flag/banner', () => {
    const r = resolveAppConfig({
      bwPrice: 3,
      priceDesignBanner: 450,
      priceDocCvResume: 80,
      designEnabled: false,
      suitEnabled: true,
      bannerTitle: 'Offer',
      bannerText: '10% off',
      bannerActive: true,
    });
    expect(r.bwPrice).toBe(3);
    expect(r.designPrices.BANNER).toBe(450);
    expect(r.documentPrices.CV_RESUME).toBe(80);
    expect(r.services.design).toBe(false);
    expect(r.services.suit).toBe(true);
    expect(r.banner.active).toBe(true);
  });

  it('pricing table reflects DB design/document prices + services + banner', () => {
    const t = buildPricingTable({
      priceDesignVisitingCard: 4, // per card
      priceDocGeneralTyping: 40,
      templatesEnabled: false,
      bannerTitle: 'Eid offer',
      bannerActive: true,
    } as any);
    expect(t.design.VISITING_CARD.unitPrice).toBe(4);
    expect(t.design.VISITING_CARD.minTotal).toBe(400);
    expect(t.document.GENERAL_TYPING.unitPricePerPage).toBe(40);
    expect(t.document.GENERAL_TYPING.colorUnitPricePerPage).toBe(60);
    expect(t.basePrices.design.VISITING_CARD).toBe(4);
    expect(t.services.templates).toBe(false);
    expect(t.services.suit).toBe(false);
    expect(t.banner).toEqual({ title: 'Eid offer', text: '', active: true });
  });

  it('seed data carries every column (env only seeds initial row)', () => {
    const seed = seedConfigData();
    expect(seed.priceDesignInvoice).toBe(5);
    expect(seed.priceDocGovtForm).toBe(50);
    expect(seed.suitEnabled).toBe(false);
    expect(seed.photoEnabled).toBe(true);
  });

  it('assertServiceEnabled rejects disabled service with SERVICE_DISABLED', async () => {
    const prisma: any = {
      config: { findFirst: async () => ({ designEnabled: false }) },
    };
    await expect(assertServiceEnabled(prisma, 'design')).rejects.toMatchObject({
      response: { code: 'SERVICE_DISABLED', service: 'design' },
    });
    const ok = await assertServiceEnabled(prisma, 'photo');
    expect(ok.services.photo).toBe(true);
    // DB down -> FAIL-CLOSED for order creation: 503 retryable, never
    // default prices / service-ON (display pricing may fall back).
    const down: any = {
      config: {
        findFirst: async () => {
          throw new Error('db');
        },
      },
    };
    await expect(assertServiceEnabled(down, 'suit')).rejects.toMatchObject({
      status: 503,
      response: { code: 'CONFIG_UNAVAILABLE', retryable: true },
    });
    await expect(assertServiceEnabled(down, 'upload')).rejects.toMatchObject({
      status: 503,
      response: { code: 'CONFIG_UNAVAILABLE', retryable: true },
    });
  });

  it('isSuitRequested', () => {
    expect(isSuitRequested('male_blazer')).toBe(true);
    expect(isSuitRequested('none')).toBe(false);
    expect(isSuitRequested('')).toBe(false);
    expect(isSuitRequested(undefined)).toBe(false);
  });
});

describe('ConfigService admin update (one page, all fields)', () => {
  function mockPrisma() {
    let row: any = null;
    return {
      config: {
        findFirst: async () => row,
        create: async ({ data }: any) => (row = { id: 'cfg-1', ...data }),
        update: async ({ data }: any) => (row = { ...row, ...data }),
      },
      get row() {
        return row;
      },
    };
  }

  it('creates seeded row, then nested update changes prices/services/banner', async () => {
    const prisma: any = mockPrisma();
    const svc = new ConfigService(prisma);
    const created = await svc.get();
    expect(created.services.suit).toBe(false);
    expect(created.designPrices.BANNER).toBe(300);

    const updated = await svc.update({
      bwPrice: 3,
      designPrices: { BANNER: 500, VISITING_CARD: 3 },
      documentPrices: { CV_RESUME: 70 },
      services: { design: false, suit: true },
      banner: { title: 'Offer', text: 'Half price', active: true },
    });
    expect(updated.bwPrice).toBe(3);
    expect(updated.designPrices.BANNER).toBe(500);
    expect(updated.documentPrices.CV_RESUME).toBe(70);
    expect(updated.services.design).toBe(false);
    expect(updated.services.suit).toBe(true);
    expect(updated.banner).toEqual({
      title: 'Offer',
      text: 'Half price',
      active: true,
    });
    // visitingCard100 mirror follows per-card price
    expect(updated.visitingCard100).toBe(300);
  });

  it('rejects invalid price/flag/banner and empty updates', async () => {
    const svc = new ConfigService(mockPrisma() as any);
    await expect(svc.update({ bwPrice: -1 })).rejects.toBeTruthy();
    await expect(
      svc.update({ services: { photo: 'yes' } }),
    ).rejects.toBeTruthy();
    await expect(
      svc.update({ banner: { title: 'x'.repeat(121) } }),
    ).rejects.toBeTruthy();
    await expect(svc.update({ nope: 1 })).rejects.toBeTruthy();
  });
});
