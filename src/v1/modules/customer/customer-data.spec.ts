import 'reflect-metadata';

jest.mock('../../shared/prisma/prisma.service', () => ({ PrismaService: class {} }));

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { CustomerDataService } from './customer-data.service';
import { StorageService } from '../../shared/storage/storage.service';
import { detailsErased } from '../../common/retention';

const customer = { id: 'c1', phone: '01711111111', name: 'Rahim' };

function setup({ running = [] as number[], failOn = '' } = {}) {
  const deleted: string[] = [];
  const writes: [string, any][] = [];
  const model = (name: string, rows: any[] = []) => ({
    findMany: jest.fn(async () => rows),
    updateMany: jest.fn((args: any) => { writes.push([name, args]); return args; }),
    deleteMany: jest.fn((args: any) => { writes.push([name, args]); return args; }),
    delete: jest.fn((args: any) => { writes.push([name, args]); return args; }),
    findUnique: jest.fn(async () => customer),
  });
  const prisma: any = {
    customer: model('customer'),
    order: {
      ...model('order'),
      findMany: jest.fn(async ({ select }: any) => select.orderNumber ? running.map((orderNumber) => ({ orderNumber }))
        : select.filePath ? [{ filePath: 'uploads/a.pdf' }, { filePath: null }] : [{ id: 'o1' }]),
    },
    photoJob: model('photoJob', [{ originalImagePath: 'photos/originals/p.jpg', processedImagePath: null }]),
    designJob: model('designJob'), documentJob: model('documentJob'),
    templateJob: model('templateJob', [{ outputFilePath: 'templates/output/cv.pdf', previewImagePath: 'templates/assets/shared.png' }]),
    printJob: model('printJob'), orderIssue: model('orderIssue'), otpCode: model('otpCode'),
    $executeRaw: jest.fn(), $transaction: jest.fn(async (all: any[]) => all),
  };
  const storage: any = {
    fileExists: () => true,
    deleteFile: jest.fn(async (k: string) => { if (k === failOn) throw new Error('disk'); deleted.push(k); }),
  };
  return { service: new CustomerDataService(prisma, storage, {} as any), prisma, deleted, writes };
}

describe('a customer asks for their data to be deleted', () => {
  it('removes files and details, keeps the order for the accounts', async () => {
    const { service, deleted, writes, prisma } = setup();
    expect(await service.erase('c1')).toEqual({ success: true, deletedFiles: 3, keptOrders: 1 });
    expect(deleted.sort()).toEqual(['photos/originals/p.jpg', 'templates/output/cv.pdf', 'uploads/a.pdf']);
    const order = writes.find(([m]) => m === 'order')![1].data;
    expect(order).toEqual({ userPhone: null, userEmail: null, fileName: null, filePath: null, fileUrl: null });
    expect(writes.find(([m]) => m === 'templateJob')![1].data.values).toEqual({ erased: true });
    expect(prisma.customer.delete).toHaveBeenCalledWith({ where: { id: 'c1' } });
  });

  it('waits while a print or refund is still running', async () => {
    const { service, deleted, prisma } = setup({ running: [12] });
    await expect(service.erase('c1')).rejects.toMatchObject({ status: 409 });
    expect(deleted).toEqual([]);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('keeps the records when a file could not be deleted, so it can be tried again', async () => {
    const { service, prisma } = setup({ failOn: 'uploads/a.pdf' });
    await expect(service.erase('c1')).rejects.toMatchObject({ status: 502 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('an erased job is never printed blank, even when it is new', () => {
    expect(detailsErased({ erased: true }, new Date(), 'documents')).toBe(true);
    expect(detailsErased({}, new Date(), 'documents')).toBe(false);
  });
});

describe('deleting a stored file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-store-'));
  const before = process.env.UPLOADS_DIR;
  let storage: StorageService;
  beforeAll(() => { process.env.UPLOADS_DIR = dir; storage = new StorageService(); });
  afterAll(() => {
    if (before === undefined) delete process.env.UPLOADS_DIR; else process.env.UPLOADS_DIR = before;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('deletes it, and does not mind if it is already gone', async () => {
    fs.writeFileSync(path.join(dir, 'a.pdf'), 'x');
    await storage.deleteFile('uploads/a.pdf');
    expect(fs.existsSync(path.join(dir, 'a.pdf'))).toBe(false);
    await expect(storage.deleteFile('uploads/a.pdf')).resolves.toBeUndefined();
  });

  it.each(['', 'uploads/', '../secret', 'a/../../secret'])('refuses %p', async (key) => {
    await expect(storage.deleteFile(key)).rejects.toThrow();
    expect(fs.existsSync(dir)).toBe(true);
  });
});
