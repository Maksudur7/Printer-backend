import { UnsupportedMediaTypeException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';

/**
 * HEIC/HEIF (iPhone) upload support.
 *
 * Multer `fileFilter`s accept `image/heic` / `image/heif` mimetypes and
 * `.heic` / `.heif` extensions (iOS Safari sometimes sends an empty or
 * `application/octet-stream` mimetype for HEIC files). Acceptance at the
 * filter is NOT storage: every HEIC/HEIF upload is converted to JPEG
 * server-side before an order/job row is created, because the agent,
 * printers and the AI service cannot process HEIC.
 *
 * Conversion uses sharp/libheif. The prebuilt sharp binaries bundle
 * libheif but, for patent reasons, usually WITHOUT an HEVC decoder, so
 * `sharp.format.heif.input.fileSuffix` lists only `.avif` and real
 * iPhone HEIC files fail to decode on a stock install. That failure is
 * surfaced honestly as HTTP 415 `HEIC_CONVERSION_UNAVAILABLE` and the
 * uploaded file is deleted — an unprocessable HEIC is never stored
 * silently. Deploying a libheif build with HEVC decode (or pointing
 * sharp at a system libvips built that way) makes the same code path
 * succeed with no other change.
 */

export const HEIC_MIMETYPES = ['image/heic', 'image/heif'] as const;
export const HEIC_EXTENSIONS = ['.heic', '.heif'] as const;

export interface UploadFileLike {
  mimetype?: string;
  originalname?: string;
  path?: string;
  buffer?: Buffer;
  filename?: string;
  size?: number;
}

export function fileExtension(name?: string): string {
  return path.extname(name || '').toLowerCase();
}

export function isHeicMime(mimetype?: string): boolean {
  return (HEIC_MIMETYPES as readonly string[]).includes(
    String(mimetype || '')
      .toLowerCase()
      .split(';')[0]
      .trim(),
  );
}

export function isHeicExtension(name?: string): boolean {
  return (HEIC_EXTENSIONS as readonly string[]).includes(fileExtension(name));
}

/** True when the client claims this upload is HEIC/HEIF by mime or name. */
export function isHeicUpload(file: UploadFileLike): boolean {
  return isHeicMime(file?.mimetype) || isHeicExtension(file?.originalname);
}

/**
 * Multer fileFilter predicate for photo uploads: the previously allowed
 * image types plus HEIC/HEIF by mimetype, or by extension when iOS sent
 * a missing/generic mimetype. The service still verifies magic bytes
 * and converts, so a renamed non-image cannot slip through as "HEIC".
 */
export function isAcceptedPhotoUpload(file: UploadFileLike): boolean {
  const mime = String(file?.mimetype || '').toLowerCase();
  if (/\/(jpg|jpeg|png|webp|bmp|heic|heif)$/i.test(mime)) return true;
  if (
    isHeicExtension(file?.originalname) &&
    (mime === '' || mime === 'application/octet-stream')
  ) {
    return true;
  }
  return false;
}

/** Multer fileFilter predicate for general print uploads (order/upload). */
export function isAcceptedPrintUpload(file: UploadFileLike): boolean {
  const mime = String(file?.mimetype || '').toLowerCase();
  if (
    /\/(pdf|jpeg|jpg|png|webp|gif|bmp|tiff|heic|heif|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/i.test(
      mime,
    )
  ) {
    return true;
  }
  if (
    isHeicExtension(file?.originalname) &&
    (mime === '' || mime === 'application/octet-stream')
  ) {
    return true;
  }
  return false;
}

// ISO-BMFF brands that mean "HEIF-family still image". `avif`/`avis`
// ride along: an AVIF mislabelled .heic decodes fine in stock sharp.
const HEIF_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'mif2',
  'msf1',
  'avif',
  'avis',
]);

/** Magic-byte check: `ftyp` box with a HEIF-family major/compatible brand. */
export function hasHeifMagic(buffer?: Buffer | null): boolean {
  if (!buffer || buffer.length < 12) return false;
  if (buffer.toString('ascii', 4, 8) !== 'ftyp') return false;
  const boxSize = buffer.readUInt32BE(0);
  const end = Math.min(buffer.length, boxSize >= 16 ? boxSize : 32);
  for (let off = 8; off + 4 <= end; off += 4) {
    // Offset 12 is minor_version, not a brand.
    if (off === 12) continue;
    if (HEIF_BRANDS.has(buffer.toString('ascii', off, off + 4))) return true;
  }
  return false;
}

export type SniffedImageFormat =
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'bmp'
  | 'gif'
  | 'tiff'
  | 'heif'
  | null;

/** Identify an image by magic bytes; null = not a recognised image. */
export function sniffImageFormat(buffer?: Buffer | null): SniffedImageFormat {
  if (!buffer || buffer.length < 4) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) return 'bmp';
  if (buffer.toString('ascii', 0, 4) === 'GIF8') return 'gif';
  if (
    (buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a) ||
    (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00)
  ) {
    return 'tiff';
  }
  if (hasHeifMagic(buffer)) return 'heif';
  return null;
}

export function heicConversionUnavailable(): UnsupportedMediaTypeException {
  return new UnsupportedMediaTypeException({
    code: 'HEIC_CONVERSION_UNAVAILABLE',
    message:
      'HEIC/HEIF photo could not be converted on this server. ' +
      'Please convert it to JPG (iPhone: Settings > Camera > Formats > ' +
      'Most Compatible, or share/export as JPG) and upload again.',
  });
}

type SharpFactory = (
  input: Buffer,
  options?: Record<string, unknown>,
) => {
  rotate: () => {
    jpeg: (opts: Record<string, unknown>) => {
      toBuffer: () => Promise<Buffer>;
    };
  };
};

/**
 * Convert a HEIC/HEIF buffer to JPEG (EXIF orientation applied).
 * Throws 415 HEIC_CONVERSION_UNAVAILABLE when libheif cannot decode it
 * (stock sharp without HEVC) or the bytes are not really HEIF.
 * `sharpImpl` is injectable for unit tests.
 */
export async function convertHeicBufferToJpeg(
  buffer: Buffer,
  sharpImpl: SharpFactory = sharp as unknown as SharpFactory,
): Promise<Buffer> {
  if (!hasHeifMagic(buffer)) throw heicConversionUnavailable();
  let jpeg: Buffer;
  try {
    jpeg = await sharpImpl(buffer, { limitInputPixels: 120_000_000 })
      .rotate()
      .jpeg({ quality: 92 })
      .toBuffer();
  } catch {
    throw heicConversionUnavailable();
  }
  if (!jpeg?.length || sniffImageFormat(jpeg) !== 'jpeg') {
    throw heicConversionUnavailable();
  }
  return jpeg;
}

export interface NormalizedImage {
  buffer: Buffer;
  mimetype: string;
  filename: string;
  convertedFromHeic: boolean;
}

/**
 * For in-memory uploads (AI proxy, detect-face, compose-sheet):
 * verify magic bytes, convert HEIC/HEIF to JPEG, reject anything that
 * is not really a supported image (client mimetype is not trusted).
 */
export async function normalizeImageBuffer(
  file: UploadFileLike,
  buffer: Buffer,
): Promise<NormalizedImage> {
  const format = sniffImageFormat(buffer);
  if (!format || format === 'gif' || format === 'tiff') {
    if (isHeicUpload(file)) throw heicConversionUnavailable();
    throw new UnsupportedMediaTypeException({
      code: 'UNSUPPORTED_IMAGE',
      message: 'Only JPG, PNG, WEBP, BMP or HEIC/HEIF images are accepted',
    });
  }
  const base = path
    .basename(file.originalname || 'photo')
    .replace(/\.[^.]*$/, '');
  if (format === 'heif') {
    const jpeg = await convertHeicBufferToJpeg(buffer);
    return {
      buffer: jpeg,
      mimetype: 'image/jpeg',
      filename: `${base || 'photo'}.jpg`,
      convertedFromHeic: true,
    };
  }
  const mimetype = format === 'jpeg' ? 'image/jpeg' : `image/${format}`;
  const ext = format === 'jpeg' ? '.jpg' : `.${format}`;
  return {
    buffer,
    mimetype,
    filename: `${base || 'photo'}${ext}`,
    convertedFromHeic: false,
  };
}

/**
 * For disk uploads (order/upload, photo-studio/upload): if the stored
 * file is HEIC/HEIF, replace it on disk with a JPEG sibling, delete the
 * HEIC original, and mutate the multer file object (path, filename,
 * mimetype, originalname, size) so downstream code only ever sees the
 * JPEG. On conversion failure the HEIC file is deleted and 415 is
 * thrown — callers must invoke this BEFORE creating DB rows.
 * Returns true when a conversion happened.
 */
export async function convertHeicFileInPlace(
  file: UploadFileLike,
): Promise<boolean> {
  if (!file?.path) {
    // In-memory variant: convert the buffer in place.
    if (file?.buffer && (isHeicUpload(file) || hasHeifMagic(file.buffer))) {
      file.buffer = await convertHeicBufferToJpeg(file.buffer);
      file.mimetype = 'image/jpeg';
      file.originalname = `${path.basename(file.originalname || 'photo').replace(/\.[^.]*$/, '')}.jpg`;
      file.size = file.buffer.length;
      return true;
    }
    return false;
  }

  const head = Buffer.alloc(64);
  let bytesRead = 0;
  try {
    const fd = fs.openSync(file.path, 'r');
    try {
      bytesRead = fs.readSync(fd, head, 0, head.length, 0);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    if (isHeicUpload(file)) throw heicConversionUnavailable();
    return false;
  }
  const isHeif = hasHeifMagic(head.subarray(0, bytesRead));
  if (!isHeif) {
    // Claimed HEIC but bytes say otherwise: never store it as-is.
    if (isHeicUpload(file)) {
      await fs.promises.unlink(file.path).catch(() => null);
      throw heicConversionUnavailable();
    }
    return false;
  }

  const jpegPath = file.path.replace(/\.[^.]*$/, '') + '.jpg';
  try {
    const jpeg = await convertHeicBufferToJpeg(
      await fs.promises.readFile(file.path),
    );
    await fs.promises.writeFile(jpegPath, jpeg);
    file.size = jpeg.length;
  } catch (err) {
    await fs.promises.unlink(file.path).catch(() => null);
    await fs.promises.unlink(jpegPath).catch(() => null);
    throw err;
  }
  await fs.promises.unlink(file.path).catch(() => null);
  file.path = jpegPath;
  if (file.filename) {
    file.filename = path.basename(jpegPath);
  }
  file.mimetype = 'image/jpeg';
  file.originalname = `${path.basename(file.originalname || 'photo').replace(/\.[^.]*$/, '')}.jpg`;
  return true;
}
