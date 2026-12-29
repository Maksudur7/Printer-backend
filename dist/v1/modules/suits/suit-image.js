"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.transparentPngSize = transparentPngSize;
exports.parseNeck = parseNeck;
const common_1 = require("@nestjs/common");
const NECK_WIDTHS_BELOW = (900 * 0.78) / 340;
const MIN_NECK_PX = 150;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function transparentPngSize(data) {
    if (data.length < 33 || !data.subarray(0, 8).equals(PNG)) {
        throw new common_1.BadRequestException('শুধু PNG ফাইল দিন');
    }
    const colorType = data[25];
    if (colorType !== 4 && colorType !== 6 && !data.includes('tRNS')) {
        throw new common_1.BadRequestException('ছবির ব্যাকগ্রাউন্ড মুছে স্বচ্ছ PNG দিন');
    }
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}
function parseNeck(raw, size) {
    let points = raw;
    try {
        if (typeof raw === 'string')
            points = JSON.parse(raw);
    }
    catch {
        points = null;
    }
    const valid = Array.isArray(points) && points.length === 3 &&
        points.every((p) => Array.isArray(p) && p.length === 2 &&
            Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
            p[0] >= 0 && p[0] <= size.width && p[1] >= 0 && p[1] <= size.height);
    if (!valid)
        throw new common_1.BadRequestException('গলার তিনটি বিন্দু দিন');
    const [left, bottom, right] = points;
    if (!(left[0] < bottom[0] && bottom[0] < right[0] &&
        bottom[1] > Math.max(left[1], right[1]))) {
        throw new common_1.BadRequestException('বিন্দুগুলো বাঁ কলার, গলার নিচ, ডান কলার — এই ক্রমে দিন');
    }
    const neckWidth = Math.hypot(right[0] - left[0], right[1] - left[1]);
    if (neckWidth < MIN_NECK_PX) {
        throw new common_1.BadRequestException('ছবিটি ছোট, প্রিন্টে ঝাপসা হবে — আরও বড় ছবি দিন');
    }
    if (size.height - (left[1] + right[1]) / 2 < NECK_WIDTHS_BELOW * neckWidth) {
        throw new common_1.BadRequestException('পোশাকের বুক পর্যন্ত থাকা ছবি দিন — এটি গলার নিচে খুব ছোট');
    }
    return [left, bottom, right];
}
//# sourceMappingURL=suit-image.js.map