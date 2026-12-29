"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PHOTO_PAPERS = exports.BACKDROP_STYLES = exports.PHOTO_TYPES = exports.PHOTO_PRESETS = exports.STUDIO_PRICE_MULTIPLIERS = void 0;
exports.studioUnitPrice = studioUnitPrice;
exports.clampCopies = clampCopies;
exports.storageFileUrl = storageFileUrl;
exports.resolvePhotoOrderSettings = resolvePhotoOrderSettings;
const money_1 = require("../../common/money");
exports.STUDIO_PRICE_MULTIPLIERS = {
    stamp: 0.6, '4_stamp': 0.6, passport: 1, '4_passport': 1, '8_passport': 1.6,
    nid: 1, job: 1, visa: 1.2, us_visa: 1.2, '4r': 1, '4r_full': 1, family_4r: 1,
    '5r': 1.5, family_5r: 1.5, '6r': 2, family_6r: 2, '8r': 3, family_8r: 3,
    frame_8x10: 3, mixed_4p2s: 1.4,
};
function studioUnitPrice(base4R, preset, sheetSize) {
    const key = String(preset || sheetSize || 'passport').trim().toLowerCase();
    const mult = exports.STUDIO_PRICE_MULTIPLIERS[key] ?? exports.STUDIO_PRICE_MULTIPLIERS[String(sheetSize || '').toLowerCase()] ?? 1;
    return (0, money_1.mulRate)(base4R, mult);
}
function clampCopies(n) {
    const v = Math.floor(Number(n) || 1);
    return Math.min(100, Math.max(1, v));
}
function storageFileUrl(relPath) {
    if (!relPath)
        return null;
    const appUrl = (process.env.BACKEND_URL || process.env.APP_URL || 'http://localhost:5000').replace(/\/$/, '');
    const clean = String(relPath).replace(/\\/g, '/').replace(/^\.?\/?uploads\//, '');
    return `${appUrl}/uploads/${clean}`;
}
exports.PHOTO_PRESETS = [
    'passport', 'nid', 'bd_passport_45x55', 'stamp', 'job', 'us_visa', '4r', 'family_4r', 'frame_8x10',
];
exports.PHOTO_TYPES = ['single', 'family'];
exports.BACKDROP_STYLES = [
    'flat', 'studio_flash', 'gradient_blue', 'gradient_grey', 'gradient_warm', 'vignette',
];
exports.PHOTO_PAPERS = [
    'auto', '4R', '5R', '6R', '8R', 'A4', 'LETTER', '8x10',
];
const PRESET_MAP = {
    passport: { photoCategory: 'passport', layoutPreset: '4_passport', sheetSize: '4R', photoType: 'single' },
    nid: { photoCategory: 'nid', layoutPreset: 'nid', sheetSize: '4R', photoType: 'single' },
    bd_passport_45x55: { photoCategory: 'bd_passport_45x55', layoutPreset: 'bd_passport_45x55', sheetSize: '4R', photoType: 'single' },
    stamp: { photoCategory: 'stamp', layoutPreset: 'stamp', sheetSize: '4R', photoType: 'single' },
    job: { photoCategory: 'passport', layoutPreset: '4_passport', sheetSize: '4R', photoType: 'single' },
    us_visa: { photoCategory: 'visa_us', layoutPreset: 'us_visa', sheetSize: '4R', photoType: 'single' },
    '4r': { photoCategory: '4r', layoutPreset: '4r_full', sheetSize: '4R', photoType: 'single' },
    family_4r: { photoCategory: 'family_4r', layoutPreset: '4r_full', sheetSize: '4R', photoType: 'family' },
    frame_8x10: { photoCategory: 'frame_8x10', layoutPreset: 'full_bleed', sheetSize: '8x10', photoType: 'family' },
};
function normalizePaper(paper) {
    if (!paper)
        return null;
    const raw = String(paper).trim();
    if (!raw || raw.toLowerCase() === 'auto')
        return null;
    if (/^\d+r$/i.test(raw))
        return raw.toUpperCase();
    if (/^8x10$/i.test(raw))
        return '8x10';
    return raw.toUpperCase();
}
function resolvePhotoOrderSettings(dto) {
    const preset = dto.preset ? String(dto.preset).trim().toLowerCase() : null;
    const mapped = preset ? PRESET_MAP[preset] : undefined;
    const explicitPaper = normalizePaper(dto.paper);
    const sheetSize = explicitPaper || dto.sheetSize || mapped?.sheetSize || '4R';
    return {
        preset,
        photoType: dto.photoType || mapped?.photoType || 'single',
        backdropStyle: dto.backdropStyle || 'flat',
        paper: explicitPaper || 'auto',
        sheetSize,
        photoCategory: dto.photoCategory || mapped?.photoCategory || 'passport',
        layoutPreset: dto.layoutPreset || mapped?.layoutPreset || '4_passport',
        govtPreset: dto.govtPreset || preset || null,
    };
}
//# sourceMappingURL=studio-pricing.js.map