/** Server-side studio price table (BDT). Client-sent unitPrice is IGNORED. */
export const STUDIO_PRICE_MULTIPLIERS: Record<string, number> = {
  stamp: 0.6, '4_stamp': 0.6, passport: 1, '4_passport': 1, '8_passport': 1.6,
  nid: 1, job: 1, visa: 1.2, us_visa: 1.2, '4r': 1, '4r_full': 1, family_4r: 1,
  '5r': 1.5, family_5r: 1.5, '6r': 2, family_6r: 2, '8r': 3, family_8r: 3,
  frame_8x10: 3, mixed_4p2s: 1.4,
};
export function studioUnitPrice(base4R: number, preset?: string | null, sheetSize?: string | null): number {
  const key = String(preset || sheetSize || 'passport').trim().toLowerCase();
  const mult = STUDIO_PRICE_MULTIPLIERS[key] ?? STUDIO_PRICE_MULTIPLIERS[String(sheetSize || '').toLowerCase()] ?? 1;
  return Math.round(base4R * mult * 100) / 100;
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

