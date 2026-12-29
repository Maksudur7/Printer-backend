/** Server-side studio price table (BDT). Client-sent unitPrice is IGNORED. */
import { mulRate } from '../../common/money';

export const STUDIO_PRICE_MULTIPLIERS: Record<string, number> = {
  stamp: 0.6, '4_stamp': 0.6, passport: 1, '4_passport': 1, '8_passport': 1.6,
  nid: 1, job: 1, visa: 1.2, us_visa: 1.2, '4r': 1, '4r_full': 1, family_4r: 1,
  '5r': 1.5, family_5r: 1.5, '6r': 2, family_6r: 2, '8r': 3, family_8r: 3,
  frame_8x10: 3, mixed_4p2s: 1.4,
};
export function studioUnitPrice(base4R: number, preset?: string | null, sheetSize?: string | null): number {
  const key = String(preset || sheetSize || 'passport').trim().toLowerCase();
  const mult = STUDIO_PRICE_MULTIPLIERS[key] ?? STUDIO_PRICE_MULTIPLIERS[String(sheetSize || '').toLowerCase()] ?? 1;
  return mulRate(base4R, mult);
}
export function clampCopies(n: any): number {
  const v = Math.floor(Number(n) || 1);
  return Math.min(100, Math.max(1, v));
}
export function storageFileUrl(relPath?: string | null): string | null {
  if (!relPath) return null;
  const appUrl = (process.env.BACKEND_URL || process.env.APP_URL || 'http://localhost:5000').replace(/\/$/, '');
  const clean = String(relPath).replace(/\\/g, '/').replace(/^\.?\/?uploads\//, '');
  return `${appUrl}/uploads/${clean}`;
}


/** Frontend photo-studio vocabulary (must match FE PHOTO_TYPES/BG_THEMES
 *  and the image-edit-ai preset/backdrop names). */
export const PHOTO_PRESETS = [
  'passport', 'nid', 'bd_passport_45x55', 'stamp', 'job', 'us_visa', '4r', 'family_4r', 'frame_8x10',
] as const;
export const PHOTO_TYPES = ['single', 'family'] as const;
export const BACKDROP_STYLES = [
  'flat', 'studio_flash', 'gradient_blue', 'gradient_grey', 'gradient_warm', 'vignette',
] as const;
export const PHOTO_PAPERS = [
  'auto', '4R', '5R', '6R', '8R', 'A4', 'LETTER', '8x10',
] as const;

/** preset -> existing PhotoJob/Order columns + agent settings.
 *  PhotoJob has no settings-JSON column, so the preset is persisted in
 *  govtPreset, the sheet choice in Order.paperSize, and photoType is
 *  re-derived from the preset. backdropStyle has no column: it is used
 *  in the initial agent dispatch only (needs a settings column +
 *  migration to survive a later re-trigger). */
const PRESET_MAP: Record<string, {
  photoCategory: string; layoutPreset: string; sheetSize: string; photoType: string;
}> = {
  passport:    { photoCategory: 'passport',    layoutPreset: '4_passport', sheetSize: '4R',    photoType: 'single' },
  nid:         { photoCategory: 'nid',         layoutPreset: 'nid',        sheetSize: '4R',    photoType: 'single' },
  // Bangladesh passport form photo; name shared with the photo AI and shop PC.
  bd_passport_45x55: { photoCategory: 'bd_passport_45x55', layoutPreset: 'bd_passport_45x55', sheetSize: '4R', photoType: 'single' },
  stamp:       { photoCategory: 'stamp',       layoutPreset: 'stamp',      sheetSize: '4R',    photoType: 'single' },
  job:         { photoCategory: 'passport',    layoutPreset: '4_passport', sheetSize: '4R',    photoType: 'single' },
  us_visa:     { photoCategory: 'visa_us',     layoutPreset: 'us_visa',    sheetSize: '4R',    photoType: 'single' },
  '4r':        { photoCategory: '4r',          layoutPreset: '4r_full',    sheetSize: '4R',    photoType: 'single' },
  family_4r:   { photoCategory: 'family_4r',   layoutPreset: '4r_full',    sheetSize: '4R',    photoType: 'family' },
  frame_8x10:  { photoCategory: 'frame_8x10',  layoutPreset: 'full_bleed', sheetSize: '8x10',  photoType: 'family' },
};

export interface PhotoOrderSettings {
  preset: string | null;
  photoType: string;
  backdropStyle: string;
  paper: string;
  sheetSize: string;
  photoCategory: string;
  layoutPreset: string;
  govtPreset: string | null;
}

function normalizePaper(paper?: string | null): string | null {
  if (!paper) return null;
  const raw = String(paper).trim();
  if (!raw || raw.toLowerCase() === 'auto') return null;
  if (/^\d+r$/i.test(raw)) return raw.toUpperCase();
  if (/^8x10$/i.test(raw)) return '8x10';
  return raw.toUpperCase();
}

/** Merge the FE field names (preset/photoType/backdropStyle/paper) with
 *  the legacy DTO names (govtPreset/layoutPreset/photoCategory/sheetSize).
 *  Explicit legacy fields win over preset-derived values, except an
 *  explicit non-auto `paper`, which is the newer name for sheetSize. */
export function resolvePhotoOrderSettings(dto: {
  preset?: string | null; photoType?: string | null;
  backdropStyle?: string | null; paper?: string | null;
  govtPreset?: string | null; layoutPreset?: string | null;
  photoCategory?: string | null; sheetSize?: string | null;
}): PhotoOrderSettings {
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
