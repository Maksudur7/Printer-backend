import { DesignStudioService } from './design-studio.service';

const job = (copyCount: number) => ({
  id: 'j', token: 'DS-1', status: 'READY', kioskId: 'SHOP-1', serviceType: 'VISITING_CARD',
  copyCount, printFilePath: 'uploads/a.pdf', paperSize: 'A4', isDoubleSide: false,
});

function service(copies: number) {
  const svc: any = Object.create(DesignStudioService.prototype);
  svc.findByTokenRaw = async () => job(copies);
  svc.resolveKiosk = async () => ({ deviceId: 'SHOP-1' });
  svc.fileAvailable = () => true;
  // The shop has no locks; the first query after the minimum check stops it.
  svc.prisma = new Proxy({}, {
    get: () => ({
      findUnique: async () => null, findFirst: async () => null, findMany: async () => [],
      update: async () => { throw new Error('accepted'); },
    }),
  });
  return svc as DesignStudioService;
}

describe('design reprint minimum', () => {
  it('refuses fewer copies than a new order needs', async () => {
    await expect(service(200).reprint('DS-1', { copyCount: 1 } as any)).rejects.toThrow(/সর্বনিম্ন অর্ডার 100/);
  });

  it('accepts the minimum, and an old smaller order as it was', async () => {
    await expect(service(200).reprint('DS-1', { copyCount: 100 } as any)).rejects.not.toThrow(/সর্বনিম্ন/);
    await expect(service(20).reprint('DS-1', { copyCount: 20 } as any)).rejects.not.toThrow(/সর্বনিম্ন/);
    await expect(service(20).reprint('DS-1', { copyCount: 5 } as any)).rejects.toThrow(/সর্বনিম্ন অর্ডার 20/);
  });
});
