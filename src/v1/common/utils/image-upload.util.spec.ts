import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import {
  convertHeicBufferToJpeg,
  convertHeicFileInPlace,
  hasHeifMagic,
  isAcceptedPhotoUpload,
  isAcceptedPrintUpload,
  isHeicUpload,
  normalizeImageBuffer,
  sniffImageFormat,
} from './image-upload.util';

function heicBytes(brand = 'heic'): Buffer {
  const buf = Buffer.alloc(32);
  buf.writeUInt32BE(32, 0);
  buf.write('ftyp', 4, 'ascii');
  buf.write(brand, 8, 'ascii');
  buf.writeUInt32BE(0, 12);
  buf.write('mif1', 16, 'ascii');
  buf.write('heic', 20, 'ascii');
  return buf;
}

const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe('HEIC/HEIF upload acceptance', () => {
  it('accepts heic/heif by mimetype and by extension (iOS generic mime)', () => {
    expect(
      isAcceptedPhotoUpload({
        mimetype: 'image/heic',
        originalname: 'IMG_1.HEIC',
      }),
    ).toBe(true);
    expect(
      isAcceptedPhotoUpload({
        mimetype: 'image/heif',
        originalname: 'IMG_2.heif',
      }),
    ).toBe(true);
    expect(
      isAcceptedPhotoUpload({
        mimetype: 'application/octet-stream',
        originalname: 'IMG_3.heic',
      }),
    ).toBe(true);
    expect(
      isAcceptedPhotoUpload({ mimetype: '', originalname: 'IMG_4.heif' }),
    ).toBe(true);
    expect(
      isAcceptedPrintUpload({
        mimetype: 'image/heic',
        originalname: 'scan.heic',
      }),
    ).toBe(true);
    expect(
      isAcceptedPrintUpload({
        mimetype: 'application/pdf',
        originalname: 'doc.pdf',
      }),
    ).toBe(true);
  });

  it('still rejects non-images and renamed executables', () => {
    expect(
      isAcceptedPhotoUpload({
        mimetype: 'application/x-msdownload',
        originalname: 'x.exe',
      }),
    ).toBe(false);
    expect(
      isAcceptedPhotoUpload({ mimetype: 'text/html', originalname: 'x.heic' }),
    ).toBe(false);
    expect(
      isAcceptedPrintUpload({ mimetype: 'text/html', originalname: 'x.html' }),
    ).toBe(false);
  });

  it('detects HEIF magic brands and sniffs formats', () => {
    expect(hasHeifMagic(heicBytes('heic'))).toBe(true);
    expect(hasHeifMagic(heicBytes('mif1'))).toBe(true);
    expect(hasHeifMagic(jpegBytes)).toBe(false);
    expect(sniffImageFormat(heicBytes())).toBe('heif');
    expect(sniffImageFormat(jpegBytes)).toBe('jpeg');
    expect(sniffImageFormat(Buffer.from('not an image'))).toBeNull();
    expect(
      isHeicUpload({ mimetype: 'image/jpeg', originalname: 'a.heic' }),
    ).toBe(true);
  });
});

describe('HEIC conversion', () => {
  it('converts via sharp when the decoder works (injected)', async () => {
    const fakeSharp = () => ({
      rotate: () => ({
        jpeg: () => ({ toBuffer: async () => jpegBytes }),
      }),
    });
    const out = await convertHeicBufferToJpeg(heicBytes(), fakeSharp as any);
    expect(sniffImageFormat(out)).toBe('jpeg');
  });

  it('honest 415 when libheif cannot decode (stock sharp, no HEVC)', async () => {
    await expect(convertHeicBufferToJpeg(heicBytes())).rejects.toMatchObject({
      status: 415,
      response: expect.objectContaining({
        code: 'HEIC_CONVERSION_UNAVAILABLE',
      }),
    });
  });

  it('rejects claimed-HEIC bytes that are not HEIF', async () => {
    await expect(
      normalizeImageBuffer(
        { mimetype: 'image/heic', originalname: 'fake.heic' },
        Buffer.from('plain text, not a photo'),
      ),
    ).rejects.toMatchObject({ status: 415 });
    await expect(
      normalizeImageBuffer(
        { mimetype: 'image/jpeg', originalname: 'fake.jpg' },
        Buffer.from('plain text, not a photo'),
      ),
    ).rejects.toMatchObject({
      status: 415,
      response: expect.objectContaining({ code: 'UNSUPPORTED_IMAGE' }),
    });
  });

  it('passes real JPEG through normalize unchanged', async () => {
    const out = await normalizeImageBuffer(
      { mimetype: 'application/octet-stream', originalname: 'p.bin' },
      jpegBytes,
    );
    expect(out.mimetype).toBe('image/jpeg');
    expect(out.filename).toBe('p.jpg');
    expect(out.convertedFromHeic).toBe(false);
  });

  it('convertHeicFileInPlace deletes the HEIC and throws 415 on failure', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heic-test-'));
    const filePath = path.join(dir, 'IMG_9.heic');
    fs.writeFileSync(filePath, heicBytes());
    const file: any = {
      path: filePath,
      mimetype: 'image/heic',
      originalname: 'IMG_9.heic',
    };
    await expect(convertHeicFileInPlace(file)).rejects.toMatchObject({
      status: 415,
    });
    expect(fs.existsSync(filePath)).toBe(false); // never stored silently
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('convertHeicFileInPlace converts a decodable HEIF-family file to .jpg', async () => {
    // AVIF is the HEIF-family codec stock sharp can decode; it proves
    // the replace-on-disk path that real HEIC takes once a HEVC-capable
    // libheif is deployed.
    const avif = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: { r: 200, g: 30, b: 30 },
      },
    })
      .avif()
      .toBuffer();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heic-test-'));
    const filePath = path.join(dir, 'IMG_10.heic');
    fs.writeFileSync(filePath, avif);
    const file: any = {
      path: filePath,
      filename: 'IMG_10.heic',
      mimetype: 'image/heic',
      originalname: 'IMG_10.heic',
    };
    await expect(convertHeicFileInPlace(file)).resolves.toBe(true);
    expect(file.path.endsWith('.jpg')).toBe(true);
    expect(file.mimetype).toBe('image/jpeg');
    expect(file.originalname).toBe('IMG_10.jpg');
    expect(fs.existsSync(filePath)).toBe(false);
    expect(sniffImageFormat(fs.readFileSync(file.path))).toBe('jpeg');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
