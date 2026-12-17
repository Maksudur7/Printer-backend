"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generatePrintSheet = generatePrintSheet;
exports.saveSheetAndPdf = saveSheetAndPdf;
const sharp_1 = __importDefault(require("sharp"));
const pdfkit_1 = __importDefault(require("pdfkit"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
function createBorderSvg(width, height, borderHex = '#D1D5DB', borderWidth = 1) {
    const svg = `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" fill="none" stroke="${borderHex}" stroke-width="${borderWidth}" />
    </svg>
  `;
    return Buffer.from(svg);
}
async function generatePrintSheet(options) {
    const { processedPhotoBuffer, layout, drawBorder = true, borderHex = '#D1D5DB', borderWidthPx = 1, } = options;
    const { paperWidthPx, paperHeightPx, photoWidthPx, photoHeightPx, slots } = layout;
    let photo = (0, sharp_1.default)(processedPhotoBuffer).resize(photoWidthPx, photoHeightPx, {
        fit: 'fill',
    });
    if (drawBorder) {
        const borderOverlay = createBorderSvg(photoWidthPx, photoHeightPx, borderHex, borderWidthPx);
        photo = (0, sharp_1.default)(await photo.toBuffer()).composite([
            { input: borderOverlay, top: 0, left: 0 },
        ]);
    }
    const preparedPhotoBuffer = await photo.toBuffer();
    const composites = slots.map((slot) => ({
        input: preparedPhotoBuffer,
        top: slot.y,
        left: slot.x,
    }));
    const sheetJpgBuffer = await (0, sharp_1.default)({
        create: {
            width: paperWidthPx,
            height: paperHeightPx,
            channels: 3,
            background: { r: 255, g: 255, b: 255 },
        },
    })
        .composite(composites)
        .jpeg({ quality: 98, chromaSubsampling: '4:4:4' })
        .withMetadata({ density: 300 })
        .toBuffer();
    const pdfBuffer = await new Promise((resolve, reject) => {
        const pdfWidthPt = (paperWidthPx / 300) * 72;
        const pdfHeightPt = (paperHeightPx / 300) * 72;
        const doc = new pdfkit_1.default({
            size: [pdfWidthPt, pdfHeightPt],
            margin: 0,
        });
        const buffers = [];
        doc.on('data', buffers.push.bind(buffers));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', reject);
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
async function saveSheetAndPdf(output, targetDir, baseName) {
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
//# sourceMappingURL=sheetGenerator.js.map