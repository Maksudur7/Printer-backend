import { BadRequestException } from '@nestjs/common';
import { PDFDocument, PDFImage } from 'pdf-lib';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import {
  UploadFileLike,
  sniffImageFormat,
} from '../../common/utils/image-upload.util';

/** Files one order may hold, and their combined size. */
export const MAX_ORDER_FILES = 10;
export const MAX_ORDER_BYTES = 50 * 1024 * 1024;

/** Longest side of a page made from a picture (A4 height, in points). */
const PICTURE_PAGE_PT = 842;

/**
 * "1-3, 5" -> [0, 1, 2, 4]: zero-based, each page once, in page order.
 * Bengali digits and dashes are accepted. Empty -> null (every page).
 * The upload page has the same rules in src/lib/pageRange.ts.
 */
export function parsePageSelection(
  input: unknown,
  pageCount: number,
): number[] | null {
  const text = (typeof input === 'string' ? input : '')
    .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
    .replace(/[–—]/g, '-')
    .replace(/[،;]/g, ',')
    .trim();
  if (!text) return null;
  const picked = new Set<number>();
  for (const part of text.split(',')) {
    if (!part.trim()) continue;
    const match = /^\s*(\d{1,5})\s*(?:-\s*(\d{1,5})\s*)?$/.exec(part);
    const from = match ? Number(match[1]) : 0;
    const to = match?.[2] ? Number(match[2]) : from;
    if (!match || from < 1 || to < from || to > pageCount) {
      throw new BadRequestException(
        `পৃষ্ঠার নম্বর ঠিক নেই। ১ থেকে ${pageCount} এর মধ্যে লিখুন, যেমন 1-3, 5`,
      );
    }
    for (let page = from; page <= to; page++) picked.add(page - 1);
  }
  if (!picked.size) return null;
  return [...picked].sort((a, b) => a - b);
}

async function readUpload(file: UploadFileLike): Promise<Buffer> {
  if (file.path) return fs.promises.readFile(file.path);
  if (file.buffer) return file.buffer;
  throw new BadRequestException('File could not be read');
}

async function loadPdf(file: UploadFileLike): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(await readUpload(file));
  } catch {
    throw new BadRequestException(
      `"${file.originalname || 'PDF'}": PDF file could not be read (corrupt or password-protected)`,
    );
  }
}

async function addPicture(target: PDFDocument, file: UploadFileLike) {
  const bytes = await readUpload(file);
  let image: PDFImage;
  try {
    if (!sniffImageFormat(bytes)) throw new Error('not an image');
    // Turned upright, on white, in a format PDF can hold.
    const jpeg = await sharp(bytes, { limitInputPixels: 120_000_000 })
      .rotate()
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 92 })
      .toBuffer();
    image = await target.embedJpg(jpeg);
  } catch {
    throw new BadRequestException(
      `"${file.originalname || 'Image'}": image file could not be read (corrupt or unsupported format)`,
    );
  }
  const scale = PICTURE_PAGE_PT / Math.max(image.width, image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  target.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
}

/** Writes the PDF next to the upload and makes `file` describe it. */
async function replaceUpload(
  file: UploadFileLike,
  pdf: PDFDocument,
  name: string,
): Promise<void> {
  const bytes = Buffer.from(await pdf.save());
  if (file.path) {
    const old = file.path;
    const next = path.join(
      path.dirname(old),
      `${crypto.randomBytes(16).toString('hex')}.pdf`,
    );
    await fs.promises.writeFile(next, bytes);
    file.path = next;
    file.filename = path.basename(next);
    await fs.promises.unlink(old).catch(() => null);
  } else {
    file.buffer = bytes;
  }
  file.size = bytes.length;
  file.mimetype = 'application/pdf';
  file.originalname = name;
}

/**
 * Turns what the customer sent into the one file the shop prints:
 * several files become a single PDF in the order given, and a page
 * selection drops the other pages. The shop PC therefore needs no
 * knowledge of either, and the price follows from the real page count.
 */
export async function preparePrintFile(
  file: UploadFileLike,
  extraFiles: UploadFileLike[],
  pages?: unknown,
): Promise<void> {
  const wantsPages = typeof pages === 'string' && pages.trim() !== '';
  if (extraFiles.length) {
    if (wantsPages) {
      throw new BadRequestException(
        'একাধিক ফাইলে পৃষ্ঠা বেছে নেওয়া যায় না। একটি ফাইল দিন, অথবা সব পৃষ্ঠা প্রিন্ট করুন।',
      );
    }
    const target = await PDFDocument.create();
    for (const part of [file, ...extraFiles]) {
      if (part.mimetype === 'application/pdf') {
        const source = await loadPdf(part);
        const copied = await target.copyPages(source, source.getPageIndices());
        copied.forEach((page) => target.addPage(page));
      } else {
        await addPicture(target, part);
      }
    }
    const first = path.parse(file.originalname || 'file').name;
    await replaceUpload(file, target, `${first} (+${extraFiles.length}).pdf`);
    return;
  }
  if (!wantsPages || file.mimetype !== 'application/pdf') return;
  const source = await loadPdf(file);
  const picked = parsePageSelection(pages, source.getPageCount());
  if (!picked || picked.length === source.getPageCount()) return;
  const target = await PDFDocument.create();
  const copied = await target.copyPages(source, picked);
  copied.forEach((page) => target.addPage(page));
  await replaceUpload(file, target, file.originalname || 'file.pdf');
}
