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
exports.MAX_ORDER_BYTES = exports.MAX_ORDER_FILES = void 0;
exports.parsePageSelection = parsePageSelection;
exports.preparePrintFile = preparePrintFile;
const common_1 = require("@nestjs/common");
const pdf_lib_1 = require("pdf-lib");
const crypto = __importStar(require("crypto"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const sharp_1 = __importDefault(require("sharp"));
const image_upload_util_1 = require("../../common/utils/image-upload.util");
exports.MAX_ORDER_FILES = 10;
exports.MAX_ORDER_BYTES = 50 * 1024 * 1024;
const PICTURE_PAGE_PT = 842;
function parsePageSelection(input, pageCount) {
    const text = (typeof input === 'string' ? input : '')
        .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
        .replace(/[–—]/g, '-')
        .replace(/[،;]/g, ',')
        .trim();
    if (!text)
        return null;
    const picked = new Set();
    for (const part of text.split(',')) {
        if (!part.trim())
            continue;
        const match = /^\s*(\d{1,5})\s*(?:-\s*(\d{1,5})\s*)?$/.exec(part);
        const from = match ? Number(match[1]) : 0;
        const to = match?.[2] ? Number(match[2]) : from;
        if (!match || from < 1 || to < from || to > pageCount) {
            throw new common_1.BadRequestException(`পৃষ্ঠার নম্বর ঠিক নেই। ১ থেকে ${pageCount} এর মধ্যে লিখুন, যেমন 1-3, 5`);
        }
        for (let page = from; page <= to; page++)
            picked.add(page - 1);
    }
    if (!picked.size)
        return null;
    return [...picked].sort((a, b) => a - b);
}
async function readUpload(file) {
    if (file.path)
        return fs.promises.readFile(file.path);
    if (file.buffer)
        return file.buffer;
    throw new common_1.BadRequestException('File could not be read');
}
async function loadPdf(file) {
    try {
        return await pdf_lib_1.PDFDocument.load(await readUpload(file));
    }
    catch {
        throw new common_1.BadRequestException(`"${file.originalname || 'PDF'}": PDF file could not be read (corrupt or password-protected)`);
    }
}
async function addPicture(target, file) {
    const bytes = await readUpload(file);
    let image;
    try {
        if (!(0, image_upload_util_1.sniffImageFormat)(bytes))
            throw new Error('not an image');
        const jpeg = await (0, sharp_1.default)(bytes, { limitInputPixels: 120_000_000 })
            .rotate()
            .flatten({ background: '#ffffff' })
            .jpeg({ quality: 92 })
            .toBuffer();
        image = await target.embedJpg(jpeg);
    }
    catch {
        throw new common_1.BadRequestException(`"${file.originalname || 'Image'}": image file could not be read (corrupt or unsupported format)`);
    }
    const scale = PICTURE_PAGE_PT / Math.max(image.width, image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    target.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
}
async function replaceUpload(file, pdf, name) {
    const bytes = Buffer.from(await pdf.save());
    if (file.path) {
        const old = file.path;
        const next = path.join(path.dirname(old), `${crypto.randomBytes(16).toString('hex')}.pdf`);
        await fs.promises.writeFile(next, bytes);
        file.path = next;
        file.filename = path.basename(next);
        await fs.promises.unlink(old).catch(() => null);
    }
    else {
        file.buffer = bytes;
    }
    file.size = bytes.length;
    file.mimetype = 'application/pdf';
    file.originalname = name;
}
async function preparePrintFile(file, extraFiles, pages) {
    const wantsPages = typeof pages === 'string' && pages.trim() !== '';
    if (extraFiles.length) {
        if (wantsPages) {
            throw new common_1.BadRequestException('একাধিক ফাইলে পৃষ্ঠা বেছে নেওয়া যায় না। একটি ফাইল দিন, অথবা সব পৃষ্ঠা প্রিন্ট করুন।');
        }
        const target = await pdf_lib_1.PDFDocument.create();
        for (const part of [file, ...extraFiles]) {
            if (part.mimetype === 'application/pdf') {
                const source = await loadPdf(part);
                const copied = await target.copyPages(source, source.getPageIndices());
                copied.forEach((page) => target.addPage(page));
            }
            else {
                await addPicture(target, part);
            }
        }
        const first = path.parse(file.originalname || 'file').name;
        await replaceUpload(file, target, `${first} (+${extraFiles.length}).pdf`);
        return;
    }
    if (!wantsPages || file.mimetype !== 'application/pdf')
        return;
    const source = await loadPdf(file);
    const picked = parsePageSelection(pages, source.getPageCount());
    if (!picked || picked.length === source.getPageCount())
        return;
    const target = await pdf_lib_1.PDFDocument.create();
    const copied = await target.copyPages(source, picked);
    copied.forEach((page) => target.addPage(page));
    await replaceUpload(file, target, file.originalname || 'file.pdf');
}
//# sourceMappingURL=print-document.js.map