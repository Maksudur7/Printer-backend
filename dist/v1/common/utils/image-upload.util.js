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
exports.HEIC_EXTENSIONS = exports.HEIC_MIMETYPES = void 0;
exports.fileExtension = fileExtension;
exports.isHeicMime = isHeicMime;
exports.isHeicExtension = isHeicExtension;
exports.isHeicUpload = isHeicUpload;
exports.isAcceptedPhotoUpload = isAcceptedPhotoUpload;
exports.isAcceptedPrintUpload = isAcceptedPrintUpload;
exports.hasHeifMagic = hasHeifMagic;
exports.sniffImageFormat = sniffImageFormat;
exports.heicConversionUnavailable = heicConversionUnavailable;
exports.convertHeicBufferToJpeg = convertHeicBufferToJpeg;
exports.normalizeImageBuffer = normalizeImageBuffer;
exports.convertHeicFileInPlace = convertHeicFileInPlace;
const common_1 = require("@nestjs/common");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const sharp_1 = __importDefault(require("sharp"));
exports.HEIC_MIMETYPES = ['image/heic', 'image/heif'];
exports.HEIC_EXTENSIONS = ['.heic', '.heif'];
function fileExtension(name) {
    return path.extname(name || '').toLowerCase();
}
function isHeicMime(mimetype) {
    return exports.HEIC_MIMETYPES.includes(String(mimetype || '')
        .toLowerCase()
        .split(';')[0]
        .trim());
}
function isHeicExtension(name) {
    return exports.HEIC_EXTENSIONS.includes(fileExtension(name));
}
function isHeicUpload(file) {
    return isHeicMime(file?.mimetype) || isHeicExtension(file?.originalname);
}
function isAcceptedPhotoUpload(file) {
    const mime = String(file?.mimetype || '').toLowerCase();
    if (/\/(jpg|jpeg|png|webp|bmp|heic|heif)$/i.test(mime))
        return true;
    if (isHeicExtension(file?.originalname) &&
        (mime === '' || mime === 'application/octet-stream')) {
        return true;
    }
    return false;
}
function isAcceptedPrintUpload(file) {
    const mime = String(file?.mimetype || '').toLowerCase();
    if (/\/(pdf|jpeg|jpg|png|webp|gif|bmp|tiff|heic|heif|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/i.test(mime)) {
        return true;
    }
    if (isHeicExtension(file?.originalname) &&
        (mime === '' || mime === 'application/octet-stream')) {
        return true;
    }
    return false;
}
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
function hasHeifMagic(buffer) {
    if (!buffer || buffer.length < 12)
        return false;
    if (buffer.toString('ascii', 4, 8) !== 'ftyp')
        return false;
    const boxSize = buffer.readUInt32BE(0);
    const end = Math.min(buffer.length, boxSize >= 16 ? boxSize : 32);
    for (let off = 8; off + 4 <= end; off += 4) {
        if (off === 12)
            continue;
        if (HEIF_BRANDS.has(buffer.toString('ascii', off, off + 4)))
            return true;
    }
    return false;
}
function sniffImageFormat(buffer) {
    if (!buffer || buffer.length < 4)
        return null;
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return 'jpeg';
    }
    if (buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47) {
        return 'png';
    }
    if (buffer.length >= 12 &&
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP') {
        return 'webp';
    }
    if (buffer[0] === 0x42 && buffer[1] === 0x4d)
        return 'bmp';
    if (buffer.toString('ascii', 0, 4) === 'GIF8')
        return 'gif';
    if ((buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a) ||
        (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00)) {
        return 'tiff';
    }
    if (hasHeifMagic(buffer))
        return 'heif';
    return null;
}
function heicConversionUnavailable() {
    return new common_1.UnsupportedMediaTypeException({
        code: 'HEIC_CONVERSION_UNAVAILABLE',
        message: 'HEIC/HEIF photo could not be converted on this server. ' +
            'Please convert it to JPG (iPhone: Settings > Camera > Formats > ' +
            'Most Compatible, or share/export as JPG) and upload again.',
    });
}
async function convertHeicBufferToJpeg(buffer, sharpImpl = sharp_1.default) {
    if (!hasHeifMagic(buffer))
        throw heicConversionUnavailable();
    let jpeg;
    try {
        jpeg = await sharpImpl(buffer, { limitInputPixels: 120_000_000 })
            .rotate()
            .jpeg({ quality: 92 })
            .toBuffer();
    }
    catch {
        throw heicConversionUnavailable();
    }
    if (!jpeg?.length || sniffImageFormat(jpeg) !== 'jpeg') {
        throw heicConversionUnavailable();
    }
    return jpeg;
}
async function normalizeImageBuffer(file, buffer) {
    const format = sniffImageFormat(buffer);
    if (!format || format === 'gif' || format === 'tiff') {
        if (isHeicUpload(file))
            throw heicConversionUnavailable();
        throw new common_1.UnsupportedMediaTypeException({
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
async function convertHeicFileInPlace(file) {
    if (!file?.path) {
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
        }
        finally {
            fs.closeSync(fd);
        }
    }
    catch {
        if (isHeicUpload(file))
            throw heicConversionUnavailable();
        return false;
    }
    const isHeif = hasHeifMagic(head.subarray(0, bytesRead));
    if (!isHeif) {
        if (isHeicUpload(file)) {
            await fs.promises.unlink(file.path).catch(() => null);
            throw heicConversionUnavailable();
        }
        return false;
    }
    const jpegPath = file.path.replace(/\.[^.]*$/, '') + '.jpg';
    try {
        const jpeg = await convertHeicBufferToJpeg(await fs.promises.readFile(file.path));
        await fs.promises.writeFile(jpegPath, jpeg);
        file.size = jpeg.length;
    }
    catch (err) {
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
//# sourceMappingURL=image-upload.util.js.map