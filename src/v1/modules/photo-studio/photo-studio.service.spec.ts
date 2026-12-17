// Prisma client is generated at deploy time; stub it for unit tests.
jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  KioskStatus: {},
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE' },
}));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));

import { Test, TestingModule } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';

jest.mock('./sheetGenerator', () => ({
  generatePrintSheet: jest.fn(),
  saveSheetAndPdf: jest.fn(),
}));

import { PhotoStudioService } from './photo-studio.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { PrintGateway } from '../print-gateway/print.gateway';
import { CustomerService } from '../customer/customer.service';

describe('PhotoStudioService AI Vision Integration', () => {
  let service: PhotoStudioService;
  const originalFetch = global.fetch;

  const mockPrisma = {
    kiosk: { findUnique: jest.fn() },
    photoJob: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    order: { create: jest.fn() },
    reprintLog: { create: jest.fn() },
  };

  const mockPrintGateway = { emitToKiosk: jest.fn() };
  const mockCustomerService = { findOrCreate: jest.fn() };

  beforeEach(async () => {
    process.env.AI_VISION_URL = 'http://ai-vision.internal:8000';
    process.env.AI_VISION_API_KEY = 'secret-key-xyz';

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PhotoStudioService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PrintGateway, useValue: mockPrintGateway },
        { provide: CustomerService, useValue: mockCustomerService },
      ],
    }).compile();

    service = module.get<PhotoStudioService>(PhotoStudioService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.AI_VISION_URL;
    delete process.env.AI_VISION_API_KEY;
    jest.restoreAllMocks();
  });

  it('forwards X-API-Key to AI Vision /health', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'ok', model: 'birefnet-portrait' }),
    });
    global.fetch = fetchMock as any;

    const result = await service.getAiVisionHealth();
    expect(result).toEqual({ status: 'ok', model: 'birefnet-portrait' });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://ai-vision.internal:8000/health',
      expect.objectContaining({
        headers: { 'X-API-Key': 'secret-key-xyz' },
      }),
    );
  });

  it('throws ServiceUnavailableException when AI Vision /health is down', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED')) as any;
    await expect(service.getAiVisionHealth()).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('proxies portrait processing to AI Vision and returns JPEG buffer', async () => {
    const fakeJpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => fakeJpeg.buffer,
    });
    global.fetch = fetchMock as any;

    const mockFile = {
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), // JPEG magic
      mimetype: 'image/jpeg',
      originalname: 'portrait.jpg',
    } as Express.Multer.File;

    const out = await service.processPortraitViaAi(mockFile, {
      bg_color_hex: '#FFFFFF',
      suit_type: 'suit_navy',
      brightness: '5',
    });

    expect(Buffer.isBuffer(out)).toBe(true);
    expect(Array.from(out)).toEqual([0xff, 0xd8, 0xff, 0xd9]);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://ai-vision.internal:8000/api/v1/process-portrait',
      expect.objectContaining({
        method: 'POST',
        headers: { 'X-API-Key': 'secret-key-xyz' },
      }),
    );
  });

  it('forwards response_format=json and review headers when detailed review layers requested', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({
        'x-needs-review': 'true',
        'x-matting-model': 'birefnet-portrait',
      }),
      json: async () => ({
        needs_review: true,
        removed_area_pct: 4.1,
        review_reasons: ['removed_area_4.1pct'],
        image_base64: 'data:image/jpeg;base64,/9j/',
        debug_overlay_base64: 'data:image/jpeg;base64,/9j/',
      }),
    });
    global.fetch = fetchMock as any;

    const mockFile = {
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), // JPEG magic
      mimetype: 'image/jpeg',
      originalname: 'portrait.jpg',
    } as Express.Multer.File;

    const out = await service.processPortraitViaAiDetailed(mockFile, {
      bg_color_hex: '#FFFFFF',
      response_format: 'json',
    });

    expect(out.contentType).toBe('application/json');
    expect(out.json.needs_review).toBe(true);
    expect(out.headers['x-needs-review']).toBe('true');
  });
});
