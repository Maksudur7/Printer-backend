import { Test, TestingModule } from '@nestjs/testing';
import { KioskService } from './kiosk.service';
import { PrismaService } from '../../shared/prisma/prisma.service';

describe('KioskService', () => {
  let service: KioskService;
  const prisma = { kiosk: { findUnique: jest.fn(), update: jest.fn() } };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [KioskService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<KioskService>(KioskService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('never stores the shop Wi-Fi password on the server', async () => {
    prisma.kiosk.findUnique.mockResolvedValue({ deviceId: 'd1' });
    prisma.kiosk.update.mockImplementation(({ data }) => ({ deviceId: 'd1', ...data }));
    const out: any = await service.updateNetwork('d1', {
      connectionType: 'wifi', wifiSsid: 'Shop', wifiPassword: 'secret123', localPort: 8765,
    });
    expect(prisma.kiosk.update.mock.calls[0][0].data.wifiPassword).toBeNull();
    expect(out.wifiPassword).toBeUndefined();
    expect(out.wifiSsid).toBe('Shop');
  });
});
