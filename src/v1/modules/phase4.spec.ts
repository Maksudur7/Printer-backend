jest.mock('../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));
jest.mock('pdfkit', () => class {});

import { FilesController } from '../shared/storage/files.controller';
import { OtpService } from './job-search/otp.service';
import { assertShopOrderAllowed } from './config/app-config';
import { validatePriceOverrides } from './config/shop-config';
import { KioskService } from './kiosk/kiosk.service';
import { PhotoStudioService } from './photo-studio/photo-studio.service';
import { ReportsService } from './reports/reports.service';
import { KiosksController } from './kiosk/kiosk.controller';
import { findFileOwnerKioskId } from '../shared/storage/file-ownership';

describe('H9: the review preview can be shown by the web app', () => {
  const res = () => ({
    setHeader: jest.fn(),
    redirect: jest.fn(),
    download: jest.fn(),
  });
  const controller = (valid: boolean) =>
    new FilesController({
      verifyLocalSig: () => valid,
      s3Configured: () => true,
      getSignedUrl: () => 'https://files.example.test/x',
    } as any);

  it('lets another origin embed a validly signed file', async () => {
    const r = res();
    await controller(true).download('photos/a.jpg', '1', 's', '', '', r as any);
    expect(r.setHeader).toHaveBeenCalledWith(
      'Cross-Origin-Resource-Policy',
      'cross-origin',
    );
  });

  it('does not loosen anything for a bad link', async () => {
    const r = res();
    await expect(
      controller(false).download('photos/a.jpg', '1', 's', '', '', r as any),
    ).rejects.toBeDefined();
    expect(r.setHeader).not.toHaveBeenCalled();
  });
});

describe('H10: history codes', () => {
  /** Stands in for the database both server processes share. */
  const database = () => {
    const rows = new Map<string, any>();
    return {
      otpCode: {
        findUnique: async ({ where }: any) => rows.get(where.phone) ?? null,
        upsert: async ({ where, create, update }: any) => {
          rows.set(
            where.phone,
            rows.has(where.phone)
              ? { ...rows.get(where.phone), ...update }
              : { attempts: 0, ...create },
          );
        },
        updateMany: async ({ where }: any) => {
          const row = rows.get(where.phone);
          if (!row || row.attempts >= where.attempts.lt) return { count: 0 };
          row.attempts += 1;
          return { count: 1 };
        },
        deleteMany: async ({ where }: any) => {
          if (!where.phone) return { count: 0 };
          return { count: rows.delete(where.phone) ? 1 : 0 };
        },
      },
    } as any;
  };
  const env = { ...process.env };
  beforeEach(() => {
    process.env = {
      ...env,
      OTP_DEV_MODE: 'true',
      JWT_SECRET: 'x'.repeat(32),
      FRONTEND_URL: 'http://localhost:3000',
    };
    delete process.env.SMS_WEBHOOK_URL;
  });
  afterAll(() => {
    process.env = env;
  });

  it('survives a restart or a second server', async () => {
    const db = database();
    const { devCode } = (await new OtpService(db).requestOtp(
      '01700000000',
    )) as any;
    const token = await new OtpService(db).verifyOtp('01700000000', devCode);
    expect(new OtpService(db).verifyToken(token)).toBe('01700000000');
  });

  it('keeps the one-a-minute and five-guess limits there too', async () => {
    const db = database();
    const { devCode } = (await new OtpService(db).requestOtp(
      '01700000000',
    )) as any;
    await expect(new OtpService(db).requestOtp('01700000000')).rejects.toThrow(
      /60/,
    );
    const wrong = devCode === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) {
      await expect(
        new OtpService(db).verifyOtp('01700000000', wrong),
      ).rejects.toThrow('Wrong');
    }
    await expect(
      new OtpService(db).verifyOtp('01700000000', devCode),
    ).rejects.toThrow(/Too many/);
  });

  it('works once only', async () => {
    const db = database();
    const otp = new OtpService(db);
    const { devCode } = (await otp.requestOtp('01700000000')) as any;
    await otp.verifyOtp('01700000000', devCode);
    await expect(otp.verifyOtp('01700000000', devCode)).rejects.toThrow(
      /expired/,
    );
  });

  it('never shows the code on a public site, whatever OTP_DEV_MODE says', async () => {
    process.env.FRONTEND_URL = 'https://print.example.com';
    await expect(
      new OtpService(database()).requestOtp('01700000000'),
    ).rejects.toThrow(/not configured/);
    process.env.FRONTEND_URL = 'http://192.168.0.10:3000';
    await expect(
      new OtpService(database()).requestOtp('01700000000'),
    ).resolves.toHaveProperty('devCode');
  });
});

describe('M3: a blank shop price means "use the general price"', () => {
  it('ignores empty fields instead of rejecting the save', () => {
    expect(
      validatePriceOverrides({
        bwPrice: 6,
        colorPrice: null,
        photo4RPrice: null,
        designPrices: { BANNER: null, POSTER: 40 },
        documentPrices: { CV_RESUME: null },
      }),
    ).toEqual({ bwPrice: 6, designPrices: { POSTER: 40 } });
  });

  it('still refuses a price of zero', () => {
    expect(() => validatePriceOverrides({ bwPrice: 0 })).toThrow();
  });
});

describe('M5: a shop is not "on" until its PC has connected', () => {
  const shop = (over: any = {}) => ({
    id: 'k1',
    deviceId: 'SHOP-1',
    name: 'S',
    status: 'OFFLINE',
    lastHeartbeat: null,
    ...over,
  });
  const db = (row: any) => {
    const update = jest.fn(async ({ data }: any) => ({ ...row, ...data }));
    return {
      update,
      prisma: {
        kiosk: {
          findUnique: jest.fn(async () => row),
          update,
          create: jest.fn(async ({ data }: any) => data),
        },
        printer: { findMany: jest.fn(async () => []) },
      } as any,
    };
  };

  it('a new shop starts off, with paper and ink unknown', async () => {
    const { prisma } = db(null);
    const made: any = await new KioskService(prisma).create({
      deviceId: 'NEW',
      name: 'New',
    } as any);
    const data = prisma.kiosk.create.mock.calls[0][0].data;
    expect(data.status).toBe('OFFLINE');
    expect(data.paperLevel).toBeUndefined();
    expect(data.lastHeartbeat).toBeUndefined();
    expect(made.apiSecret).toBeDefined();
  });

  it('takes no orders before the first connection', async () => {
    await expect(
      assertShopOrderAllowed(db(shop()).prisma, 'SHOP-1'),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'SHOP_NOT_CONNECTED' },
    });
    await expect(
      assertShopOrderAllowed(
        db(shop({ lastHeartbeat: new Date() })).prisma,
        'SHOP-1',
      ),
    ).resolves.toBeUndefined();
  });

  it('comes on with its first heartbeat', async () => {
    const { prisma, update } = db(shop());
    await new KioskService(prisma).updateHeartbeat('SHOP-1');
    expect(update.mock.calls[0][0].data.status).toBe('ONLINE');
  });

  it('stays off if an admin switched a connected shop off', async () => {
    const { prisma, update } = db(shop({ lastHeartbeat: new Date() }));
    await new KioskService(prisma).updateHeartbeat('SHOP-1');
    expect(update).not.toHaveBeenCalled();
  });
});

describe('M11: the shop prints the photo the customer approved', () => {
  const job = {
    id: 'j1',
    token: 'PH-1',
    orderId: 'o1',
    kioskId: 'SHOP-1',
    status: 'PROCESSING',
    originalImagePath: 'photos/originals/a.jpg',
    bgRemoved: false,
    suitType: 'male_blazer',
    previewFlagged: true,
    order: {},
  };

  const service = (over: any = {}) => {
    const emit = jest.fn(() => true);
    const update = jest.fn(async ({ data }: any) => ({
      ...job,
      ...over,
      ...data,
    }));
    const prisma: any = {
      photoJob: {
        findUnique: jest.fn(async () => ({ ...job, ...over })),
        update,
      },
      order: { update: jest.fn(async () => ({})) },
      kiosk: { findUnique: jest.fn(async () => ({ deviceId: 'SHOP-1' })) },
    };
    const storage: any = {
      saveFile: jest.fn(),
      getSignedUrl: (key: string) => `https://api.example.test/signed/${key}`,
    };
    const s = new PhotoStudioService(
      prisma,
      { emitToKiosk: emit, dispatchIfPaid: jest.fn() } as any,
      {} as any,
      storage,
    );
    return { s, emit, update };
  };

  it('tells the shop PC not to add a suit to a finished picture, and where to get it', async () => {
    const { s, emit } = service();
    await s.triggerProcessing('j1');
    const sent: any = (emit.mock.calls[0] as any)[2];
    expect(sent.settings).toMatchObject({ bgRemoved: false, suitType: 'none' });
    expect(sent.imageUrl).toBe(
      'https://api.example.test/signed/photos/originals/a.jpg',
    );
  });

  it('keeps a preview the AI flagged waiting for staff', async () => {
    const { s, update } = service();
    await s.uploadStudioOutput(
      'j1',
      'SHOP-1',
      {
        buffer: Buffer.from('x'),
        originalname: 'sheet.jpg',
        mimetype: 'image/jpeg',
      } as any,
      'sheet',
    );
    expect(update.mock.calls[0][0].data.status).toBe('NEEDS_REVIEW');
  });

  it('M12: saves a staff touch-up and prints that picture instead', async () => {
    const { s, emit, update } = service({
      status: 'NEEDS_REVIEW',
      brightness: 20,
    });
    await s.touchUp('j1', {
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]),
      originalname: 't.jpg',
      mimetype: 'image/jpeg',
    } as any);
    const data = update.mock.calls[0][0].data;
    expect(data).toMatchObject({
      status: 'PROCESSING',
      bgRemoved: false,
      previewFlagged: false,
      sheetImagePath: null,
      brightness: 0,
    });
    expect(data.originalImagePath).toMatch(/^photos\/originals\/.+\.jpg$/);
    expect((emit.mock.calls[0] as any)[1]).toBe('process_photo_job');
  });

  it('M12: only for a photo waiting for review', async () => {
    const { s } = service({ status: 'COMPLETED' });
    await expect(
      s.touchUp('j1', { buffer: Buffer.from([0xff, 0xd8, 0xff]) } as any),
    ).rejects.toMatchObject({ status: 409 });
  });
});

describe('M12: what the touch-up screen is given', () => {
  it('sends the backdrop colour and the unprocessed crop with a flagged job', async () => {
    const job = {
      id: 'j1',
      token: 'PH-1',
      status: 'NEEDS_REVIEW',
      kioskId: 'SHOP-1',
      bgColor: '#DCEEFF',
      bgRemoved: false,
      order: null,
      customer: null,
      originalImagePath: 'photos/originals/a.jpg',
      restoreImagePath: 'photos/originals/a_restore.jpg',
      processedImagePath: null,
      sheetImagePath: null,
      thumbnailPath: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const prisma: any = {
      photoJob: { findMany: jest.fn().mockResolvedValue([job]) },
    };
    const service = new PhotoStudioService(
      prisma,
      {} as any,
      {} as any,
      {
        getSignedUrl: (key: string) => `https://api.example.test/signed/${key}`,
      } as any,
    );
    const list: any = await service.listNeedsReview();
    expect(list.jobs[0]).toMatchObject({
      bgColor: '#DCEEFF',
      bgRemoved: false,
      restoreUrl:
        'https://api.example.test/signed/photos/originals/a_restore.jpg',
    });
  });
});

describe('M2: staff can find an order by its number', () => {
  it('searches the history by the short order number, with or without #', async () => {
    const prisma: any = {
      order: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new ReportsService(prisma);
    for (const typed of ['42', '#42']) {
      await service.jobHistory(
        { user: { role: 'SUPER_ADMIN' } },
        { token: typed },
      );
      expect(prisma.order.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { orderNumber: 42 } }),
      );
    }
  });
});

describe('M4: the admin shop detail page', () => {
  it('gets the shop with its locks, not the trimmed public view', async () => {
    const kiosk = {
      id: 'k1',
      deviceId: 'SHOP-1',
      name: 'Shop',
      status: 'ONLINE',
      lastHeartbeat: new Date(),
      softwareVersion: '1.2.3',
      shopLocked: false,
      apiSecret: 's',
    };
    const service = new KioskService({
      kiosk: { findUnique: jest.fn().mockResolvedValue(kiosk) },
      printer: { findMany: jest.fn().mockResolvedValue([]) },
    } as any);
    const controller = new KiosksController(service);
    const detail: any = await controller.detail('SHOP-1');
    expect(detail).toMatchObject({
      shopLocked: false,
      softwareVersion: '1.2.3',
    });
    expect(detail.shop.apiSecret).toBeUndefined();
  });
});

describe('M12: the unprocessed crop belongs to its shop', () => {
  it('is recognised by the file link check', async () => {
    const prisma: any = {
      photoJob: {
        findMany: jest
          .fn()
          .mockImplementation(async ({ where }) =>
            JSON.stringify(where).includes('restoreImagePath')
              ? [{ kioskId: 'SHOP-1' }]
              : [],
          ),
      },
    };
    await expect(
      findFileOwnerKioskId(prisma, 'photos/originals/a_restore.jpg'),
    ).resolves.toBe('SHOP-1');
  });
});
