import * as os from 'os';
import * as path from 'path';
import { OrderService } from './order.service';
import { wordKind, wordToPdf } from './word-to-pdf';

const ole = (stream: string) => Buffer.concat([
  Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(64), Buffer.from(stream, 'utf16le')]);
const zip = (name: string) => Buffer.concat([
  Buffer.from('504b0304', 'hex'), Buffer.alloc(26), Buffer.from(name)]);

describe('Word files', () => {
  const saved = process.env.SOFFICE_PATH;
  afterEach(() => {
    if (saved === undefined) delete process.env.SOFFICE_PATH;
    else process.env.SOFFICE_PATH = saved;
  });

  it('are recognised by content, not by name', () => {
    expect(wordKind(ole('WordDocument'))).toBe('doc');
    expect(wordKind(zip('word/document.xml'))).toBe('docx');
    expect(wordKind(ole('Workbook'))).toBeNull();
    expect(wordKind(zip('xl/workbook.xml'))).toBeNull();
    expect(wordKind(Buffer.from('<html><img src="http://10.0.0.1/"></html>'))).toBeNull();
    expect(wordKind(Buffer.alloc(0))).toBeNull();
  });

  it('ask for a PDF when they cannot be converted here', async () => {
    process.env.SOFFICE_PATH = path.join(os.tmpdir(), 'no-such-libreoffice');
    await expect(wordToPdf(zip('word/document.xml'))).rejects.toMatchObject({ status: 503 });
    await expect(wordToPdf(Buffer.from('plain text'))).rejects.toMatchObject({ status: 400 });
  });

  it('are converted only for a known shop', async () => {
    const service = new OrderService({ kiosk: { findUnique: async () => null } } as any, {} as any);
    const file = { buffer: zip('word/document.xml') } as any;
    await expect(service.wordToPdf(file, 'nobody')).rejects.toMatchObject({ status: 400 });
    await expect(service.wordToPdf(file)).rejects.toMatchObject({ status: 400 });
    await expect(service.wordToPdf(undefined, 'shop')).rejects.toMatchObject({ status: 400 });
  });
});
