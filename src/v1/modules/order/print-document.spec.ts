import { PDFDocument } from 'pdf-lib';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { of } from 'rxjs';
import {
  IdempotencyInterceptor,
  clearIdempotencyMemoryStore,
} from '../../common/idempotency.interceptor';
import { OrderService } from './order.service';
import { parsePageSelection, preparePrintFile } from './print-document';

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'print-doc-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** Each page has its own width, so a page can be recognised later. */
async function pdf(name: string, widths: number[]): Promise<any> {
  const doc = await PDFDocument.create();
  widths.forEach((w) => doc.addPage([w, 500]));
  return stored(name, 'application/pdf', Buffer.from(await doc.save()));
}
async function picture(name: string, width: number, height: number): Promise<any> {
  return stored(name, 'image/png', await sharp({
    create: { width, height, channels: 3, background: 'red' } }).png().toBuffer());
}
function stored(name: string, mimetype: string, bytes: Buffer): any {
  const file = path.join(dir, `${Math.random().toString(36).slice(2)}${path.extname(name)}`);
  fs.writeFileSync(file, bytes);
  return { originalname: name, mimetype, path: file, size: bytes.length };
}
async function widths(file: any): Promise<number[]> {
  const doc = await PDFDocument.load(fs.readFileSync(file.path));
  return doc.getPages().map((p) => Math.round(p.getWidth()));
}

describe('parsePageSelection', () => {
  it('reads ranges, single pages and Bengali digits', () => {
    expect(parsePageSelection('1-3, 5', 9)).toEqual([0, 1, 2, 4]);
    expect(parsePageSelection('৫, ২–৩, 2', 9)).toEqual([1, 2, 4]);
    expect(parsePageSelection('  ', 9)).toBeNull();
    expect(parsePageSelection(undefined, 9)).toBeNull();
  });
  it.each(['0', '10', '3-1', 'a', '1-', '1--2', '2-99999'])('refuses %s', (text) => {
    expect(() => parsePageSelection(text, 9)).toThrow();
  });
});

describe('preparePrintFile', () => {
  it('keeps only the chosen pages and drops the original upload', async () => {
    const file = await pdf('notes.pdf', [101, 102, 103, 104]);
    const before = file.path;
    await preparePrintFile(file, [], '2,4');
    expect(await widths(file)).toEqual([102, 104]);
    expect(file.originalname).toBe('notes.pdf');
    expect(fs.existsSync(before)).toBe(false);
  });

  it('leaves the file alone when every page is wanted', async () => {
    const file = await pdf('notes.pdf', [101, 102]);
    const before = file.path;
    await preparePrintFile(file, [], '1-2');
    await preparePrintFile(file, [], '');
    expect(file.path).toBe(before);
  });

  it('joins PDFs and pictures in order, keeping picture shape', async () => {
    const file = await pdf('a.pdf', [101, 102]);
    await preparePrintFile(file, [await picture('b.png', 400, 200), await pdf('c.pdf', [103])]);
    expect(await widths(file)).toEqual([101, 102, 842, 103]);
    expect(file.mimetype).toBe('application/pdf');
    expect(file.originalname).toBe('a (+2).pdf');
  });

  it('refuses a page choice across several files, and a broken file by name', async () => {
    await expect(preparePrintFile(await pdf('a.pdf', [101]), [await pdf('b.pdf', [102])], '1'))
      .rejects.toMatchObject({ status: 400 });
    const broken = stored('bad.pdf', 'application/pdf', Buffer.from('nope'));
    await expect(preparePrintFile(await pdf('a.pdf', [101]), [broken]))
      .rejects.toThrow(/bad\.pdf/);
  });
});

describe('createOrder with prepared files', () => {
  const service = () => new OrderService({
    config: { findFirst: async () => null, findUnique: async () => null },
    kiosk: { findUnique: async () => ({ id: 'k', deviceId: 'shop' }) },
    printer: { findMany: async () => [] },
    order: { create: async ({ data }: any) => ({ id: 'o', ...data }) },
  } as any, {} as any);

  it('charges for the pages that will be printed and keeps one file', async () => {
    const file = await pdf('a.pdf', [101, 102, 103]);
    const order: any = await service().createOrder({ kioskId: 'shop', pages: '1,3', copyCount: 2 }, file);
    const full: any = await service().createOrder({ kioskId: 'shop', copyCount: 2 }, await pdf('a.pdf', [101]));
    expect(order.pageCount).toBe(2);
    expect(Number(order.totalAmount)).toBe(Number(full.totalAmount) * 2);

    const joined: any = await service().createOrder({ kioskId: 'shop' },
      await pdf('a.pdf', [101, 102]), [await picture('b.png', 20, 40)]);
    expect(joined.pageCount).toBe(3);
    expect(fs.readdirSync(dir)).toHaveLength(3); // one per order
  });

  it('refuses Word files whatever page count is claimed, leaving nothing behind', async () => {
    const word = () => stored('a.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document', Buffer.from('PK'));
    await expect(service().createOrder({ kioskId: 'shop', pageCount: 1 }, word()))
      .rejects.toMatchObject({ status: 400 });
    await expect(service().createOrder({ kioskId: 'shop' }, await pdf('a.pdf', [101]), [word()]))
      .rejects.toMatchObject({ status: 400 });
    expect(fs.readdirSync(dir)).toHaveLength(0);
  });
});

describe('retry of an order with several files', () => {
  it('replays the same files, refuses different ones and removes the copies', async () => {
    clearIdempotencyMemoryStore();
    const interceptor = new IdempotencyInterceptor();
    let made = 0;
    const send = async (second: any) => {
      const files = { file: [await pdf('a.pdf', [101])], files: [second] };
      // pdf-lib stamps the time, so give both sends identical first files.
      fs.writeFileSync(files.file[0].path, 'same'); files.file[0].size = 4;
      const req = { method: 'POST', url: '/v1/order/upload', headers: { 'idempotency-key': 'k1' },
        body: { kioskId: 'shop' }, params: {}, files };
      const ctx: any = { switchToHttp: () => ({ getRequest: () => req }) };
      let out: unknown;
      (await interceptor.intercept(ctx, { handle: () => of({ n: ++made }) }))
        .subscribe((v) => { out = v; });
      return { out, files };
    };
    expect((await send(await picture('b.png', 10, 10))).out).toEqual({ n: 1 });
    const again = await send(await picture('b.png', 10, 10));
    expect(again.out).toEqual({ n: 1 });
    await new Promise((r) => setTimeout(r, 50));
    expect(fs.existsSync(again.files.file[0].path)).toBe(false);
    expect(fs.existsSync(again.files.files[0].path)).toBe(false);
    await expect(send(await picture('b.png', 11, 10))).rejects.toMatchObject({ status: 409 });
  });
});
