// Prisma client is generated at deploy time; stub it for unit tests.
jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  KioskStatus: {},
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE' },
}));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));

jest.mock('./sheetGenerator', () => ({
  generatePrintSheet: jest.fn(),
  saveSheetAndPdf: jest.fn(),
}));

import { PhotoStudioService } from './photo-studio.service';

const jpegFile = (overrides: any = {}) =>
  ({
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
    mimetype: 'image/jpeg',
    originalname: 'portrait.jpg',
    ...overrides,
  }) as Express.Multer.File;

function makeService() {
  const prisma: any = {
    kiosk: {
      findUnique: jest.fn(async ({ where }: any) =>
        where.deviceId === 'K1' || where.id === 'K1'
          ? { deviceId: 'K1', id: 'kiosk-row' }
          : null,
      ),
    },
  };
  const gateway: any = { emitToKiosk: jest.fn() };
  const customer: any = { findOrCreate: jest.fn() };
  return new PhotoStudioService(prisma, gateway, customer);
}

describe('public AI proxy bounds', () => {
  const OLD_ENV = { ...process.env };
  const originalFetch = global.fetch;
  beforeEach(() => {
    process.env.AI_VISION_URL = 'http://ai-vision.internal:8000';
    delete process.env.REQUIRE_KIOSK_FOR_AI;
    delete process.env.ALLOW_AI_DEBUG;
    delete process.env.AI_PROXY_MAX_CONCURRENT;
  });
  afterEach(() => {
    process.env = { ...OLD_ENV };
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('rejects non-image blobs without calling the AI service', async () => {
    const svc = makeService();
    global.fetch = jest.fn() as any;
    await expect(
      svc.processPortraitViaAiDetailed(
        jpegFile({ buffer: Buffer.from('definitely not an image') }),
        {},
      ),
    ).rejects.toMatchObject({ status: 415 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects undecodable HEIC with 415 before calling AI', async () => {
    const svc = makeService();
    global.fetch = jest.fn() as any;
    const heic = Buffer.alloc(32);
    heic.writeUInt32BE(32, 0);
    heic.write('ftyp', 4, 'ascii');
    heic.write('heic', 8, 'ascii');
    await expect(
      svc.processPortraitViaAiDetailed(
        jpegFile({
          buffer: heic,
          mimetype: 'image/heic',
          originalname: 'a.heic',
        }),
        {},
      ),
    ).rejects.toMatchObject({
      status: 415,
      response: expect.objectContaining({
        code: 'HEIC_CONVERSION_UNAVAILABLE',
      }),
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('strips include_debug from anonymous callers', async () => {
    const svc = makeService();
    let sentForm: FormData | undefined;
    global.fetch = jest.fn(async (_url: any, init: any) => {
      sentForm = init.body;
      return {
        ok: true,
        headers: new Headers(),
        arrayBuffer: async () => new Uint8Array([0xff, 0xd8]).buffer,
      };
    }) as any;
    await svc.processPortraitViaAiDetailed(jpegFile(), {
      preset: 'passport_bd',
      include_debug: 'true',
    });
    expect(sentForm!.get('include_debug')).toBeNull();
    expect(sentForm!.get('preset')).toBe('passport_bd');
  });

  it('enforces the concurrency cap with 429 instead of queueing', async () => {
    process.env.AI_PROXY_MAX_CONCURRENT = '1';
    const svc = makeService();
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    global.fetch = jest.fn(async () => {
      await gate;
      return {
        ok: true,
        headers: new Headers(),
        arrayBuffer: async () => new Uint8Array([0xff, 0xd8]).buffer,
      };
    }) as any;
    const first = svc.processPortraitViaAiDetailed(jpegFile(), {});
    // Let the first call reach fetch and occupy the single slot.
    await new Promise((r) => setImmediate(r));
    await expect(
      svc.processPortraitViaAiDetailed(jpegFile(), {}),
    ).rejects.toMatchObject({ status: 429 });
    release();
    await expect(first).resolves.toMatchObject({ contentType: 'image/jpeg' });
    // Slot freed: a later call succeeds.
    await expect(
      svc.processPortraitViaAiDetailed(jpegFile(), {}),
    ).resolves.toMatchObject({ contentType: 'image/jpeg' });
  });

  it('kiosk binding: unknown kiosk rejected; required when flag on', async () => {
    const svc = makeService();
    global.fetch = jest.fn(async () => ({
      ok: true,
      headers: new Headers(),
      arrayBuffer: async () => new Uint8Array([0xff, 0xd8]).buffer,
    })) as any;
    await expect(
      svc.processPortraitViaAiDetailed(jpegFile(), { kioskId: 'NOPE' }),
    ).rejects.toThrow(/কিওস্ক/);
    await expect(
      svc.processPortraitViaAiDetailed(jpegFile(), { kioskId: 'K1' }),
    ).resolves.toBeTruthy();
    process.env.REQUIRE_KIOSK_FOR_AI = 'true';
    await expect(
      svc.processPortraitViaAiDetailed(jpegFile(), {}),
    ).rejects.toThrow(/kioskId is required/);
  });
});
