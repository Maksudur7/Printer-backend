import 'reflect-metadata';

jest.mock('@prisma/client', () => ({
  PaymentStatus: { PENDING: 'PENDING', COMPLETED: 'COMPLETED' },
  PrintStatus: { WAITING_FOR_PAYMENT: 'WAITING_FOR_PAYMENT' },
  PrismaClient: class {},
}));
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../../modules/print-gateway/print.gateway', () => ({
  PrintGateway: class {},
}));

import { findFileOwnerKioskId } from './file-ownership';

/** order table holding the given filePath, honouring equals + endsWith. */
function prismaWithOrder(filePath: string) {
  const row: any = { kioskId: 'kiosk-1', filePath, fileUrl: null };
  const matches = (where: any) =>
    where.OR.some((clause: any) =>
      Object.entries(clause).some(([field, want]: [string, any]) => {
        const value = String(row[field] ?? '');
        return typeof want === 'string' ? value === want : value.endsWith(want.endsWith);
      }),
    );
  return {
    order: { findMany: jest.fn(async ({ where }: any) => (matches(where) ? [row] : [])) },
  };
}

describe('upload ownership on a Windows server', () => {
  it.each([
    'uploads/abc123.pdf',
    'uploads\\abc123.pdf', // stored by multer on Windows before this fix
    'D:\\app\\uploads\\abc123.pdf',
    'abc123.pdf',
  ])('the owning shop is found for %s', async (stored) => {
    const owner = await findFileOwnerKioskId(prismaWithOrder(stored), 'abc123.pdf');
    expect(owner).toBe('kiosk-1');
  });

  it('a filename that only shares a suffix is not a match', async () => {
    const prisma = prismaWithOrder('uploads\\zzabc123.pdf');
    expect(await findFileOwnerKioskId(prisma, 'abc123.pdf')).toBeNull();
  });
});
