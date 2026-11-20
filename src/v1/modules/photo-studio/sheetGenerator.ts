/**
 * sheetGenerator.ts
 * High-Speed Node.js 300 DPI Compositor using Sharp & PDFKit
 * Generates pixel-perfect 300 DPI print sheets and 1:1 physical scale PDF files.
 */

import sharp from 'sharp';
import PDFDocument from 'pdfkit';
import * as fs from 'fs';
import * as path from 'path';
import { LayoutPlan, PhotoSlot } from './layoutEngine';

export interface SheetGenerationOptions {
  processedPhotoBuffer: Buffer;
  layout: LayoutPlan;
  drawBorder?: boolean;
  borderHex?: string;      // Default '#D1D5DB'
  borderWidthPx?: number;  // Default 1px
  cornerMarks?: boolean;
}

export interface SheetOutput {
  sheetJpgBuffer: Buffer;
  pdfBuffer: Buffer;
  widthPx: number;
  heightPx: number;
  dpi: number;
}

/**
 * Creates clean hairline cutting borders for paper trimmers
 */
function createBorderSvg(
  width: number,
  height: number,
  borderHex: string = '#D1D5DB',
  borderWidth: number = 1
): Buffer {
  const svg = `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" fill="none" stroke="${borderHex}" stroke-width="${borderWidth}" />
    </svg>
  `;
  return Buffer.from(svg);
}

/**
 * Builds the 300 DPI composite sheet and PDF document
 */
export async function generatePrintSheet(
  options: SheetGenerationOptions
): Promise<SheetOutput> {
  const {
    processedPhotoBuffer,
    layout,
    drawBorder = true,
    borderHex = '#D1D5DB',
    borderWidthPx = 1,
  } = options;

  const { paperWidthPx, paperHeightPx, photoWidthPx, photoHeightPx, slots } = layout;

  // 1. Prepare individual photo resized to exact target pixel dimensions @ 300 DPI
  let photo = sharp(processedPhotoBuffer).resize(photoWidthPx, photoHeightPx, {
    fit: 'fill',
  });

  if (drawBorder) {
    const borderOverlay = createBorderSvg(
      photoWidthPx,
      photoHeightPx,
      borderHex,
      borderWidthPx
    );
    photo = sharp(await photo.toBuffer()).composite([
      { input: borderOverlay, top: 0, left: 0 },
    ]);
  }

  const preparedPhotoBuffer = await photo.toBuffer();

  // 2. Prepare composite instructions for all calculated layout slots
  const composites = slots.map((slot: PhotoSlot) => ({
    input: preparedPhotoBuffer,
    top: slot.y,
    left: slot.x,
  }));

  // 3. Create pure white canvas at exact paper dimensions with 300 DPI density metadata
  const sheetJpgBuffer = await sharp({
    create: {
      width: paperWidthPx,
      height: paperHeightPx,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .composite(composites)
    .jpeg({ quality: 98, chromaSubsampling: '4:4:4' })
    .withMetadata({ density: 300 }) // Injects 300 DPI metadata in Exif/JFIF header
    .toBuffer();

  // 4. Generate 1:1 Scale Print-Ready PDF via PDFKit (72 pt per inch standard)
  const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
    // 300 px = 1 inch = 72 points
    const pdfWidthPt = (paperWidthPx / 300) * 72;
    const pdfHeightPt = (paperHeightPx / 300) * 72;

    const doc = new PDFDocument({
      size: [pdfWidthPt, pdfHeightPt],
      margin: 0,
    });

    const buffers: Buffer[] = [];
    doc.on('data', buffers.push.bind(buffers));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    // Place high-res JPEG image filling entire page boundary 1:1
    doc.image(sheetJpgBuffer, 0, 0, {
      width: pdfWidthPt,
      height: pdfHeightPt,
    });

    doc.end();
  });

  return {
    sheetJpgBuffer,
    pdfBuffer,
    widthPx: paperWidthPx,
    heightPx: paperHeightPx,
    dpi: 300,
  };
}

/**
 * Utility to save sheet image and PDF to disk
 */
export async function saveSheetAndPdf(
  output: SheetOutput,
  targetDir: string,
  baseName: string
): Promise<{ sheetPath: string; pdfPath: string }> {
  fs.mkdirSync(targetDir, { recursive: true });

  const sheetFile = path.join(targetDir, `${baseName}_sheet.jpg`);
  const pdfFile = path.join(targetDir, `${baseName}_sheet.pdf`);

  await fs.promises.writeFile(sheetFile, output.sheetJpgBuffer);
  await fs.promises.writeFile(pdfFile, output.pdfBuffer);

  return {
    sheetPath: sheetFile,
    pdfPath: pdfFile,
  };
}
