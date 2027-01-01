/** Server-side design/document pricing. Client unitPrice is ignored.
 *  Base prices come from the DB Config row (admin page); the env vars
 *  below are only the initial seed/fallback when no DB price is passed. */
import { mulQty, mulRate } from '../../common/money';

const num = (k: string, d: number) => {
  const v = parseFloat(process.env[k] || '');
  return Number.isFinite(v) && v > 0 ? v : d;
};

// Per-copy BDT by design service (env override: PRICE_DESIGN_<TYPE>)
export const DESIGN_BASE: Record<string, number> = {
  VISITING_CARD: 2.5, ID_CARD_STUDENT: 50, ID_CARD_OFFICE: 50,
  BANNER: 300, POSTER: 100, LEAFLET: 5, WEDDING_CARD: 30,
  MILAD_CARD: 10, CASH_MEMO: 5, INVOICE: 5,
};
const PAPER_MULT: Record<string, number> = {
  A4: 1, A3: 2, LEGAL: 1.3, LETTER: 1, '4R': 0.8, '5R': 1, '6R': 1.4, '8R': 2.2,
};

export function designUnitPrice(serviceType: string, paperSize?: string, doubleSide?: boolean, baseOverride?: number | null): number {
  const key = String(serviceType || '').toUpperCase();
  const base = baseOverride && baseOverride > 0
    ? baseOverride
    : num(`PRICE_DESIGN_${key}`, DESIGN_BASE[key] ?? 20);
  const mult = PAPER_MULT[String(paperSize || 'A4').toUpperCase()] ?? 1;
  // Exact paisa math: base x paper mult x double-side, no float drift.
  return mulRate(mulRate(base, mult), doubleSide ? 1.6 : 1);
}

export function designTotal(serviceType: string, copyCount: number, paperSize?: string, doubleSide?: boolean, baseOverride?: number | null) {
  const copies = Math.min(10000, Math.max(1, Math.floor(copyCount) || 1));
  const unitPrice = designUnitPrice(serviceType, paperSize, doubleSide, baseOverride);
  return { unitPrice, copyCount: copies, totalAmount: mulQty(unitPrice, copies) };
}

// Per-page BDT by document type
export const DOC_BASE: Record<string, number> = {
  CV_RESUME: 50, BIODATA: 50, LEGAL_DEED: 200, AFFIDAVIT: 150,
  GENERAL_TYPING: 30, GOVT_FORM: 50,
};

export function documentTotal(docType: string, pageCount: number, copyCount: number, isColor?: boolean, baseOverride?: number | null) {
  const key = String(docType || '').toUpperCase();
  const pages = Math.min(500, Math.max(1, Math.floor(pageCount) || 1));
  const copies = Math.min(1000, Math.max(1, Math.floor(copyCount) || 1));
  const base = baseOverride && baseOverride > 0
    ? baseOverride
    : num(`PRICE_DOC_${key}`, DOC_BASE[key] ?? 30);
  const unitPrice = mulRate(base, isColor ? 1.5 : 1);
  return { unitPrice, pageCount: pages, copyCount: copies,
    totalAmount: mulQty(unitPrice, pages * copies) };
}

/** Minimum order quantity per design service (catalog minQuantity). */
const DESIGN_MIN_QTY: Record<string, number> = {
  VISITING_CARD: 100, CASH_MEMO: 50, INVOICE: 50, LEAFLET: 100,
  MILAD_CARD: 50, WEDDING_CARD: 50,
};
export function designMinQuantity(serviceType: string): number {
  return DESIGN_MIN_QTY[String(serviceType || '').toUpperCase()] ?? 1;
}

/**
 * Canonical print paper for a job. The frontend sends card *dimensions*
 * ('3.5" × 2"') as paperSize; printing/pricing must use the sheet the
 * agent actually renders (visiting cards: 10-up A4; ID: CR80), otherwise
 * printer routing and price multipliers see a nonsense paper name.
 */
export function normalizeDesignPaper(serviceType: string, paperSize?: string): string {
  const svc = String(serviceType || '').toUpperCase();
  if (svc === 'VISITING_CARD') return 'A4';
  if (svc.startsWith('ID_CARD')) return 'CR80';
  if (svc === 'BANNER') return 'A3';
  if (svc === 'CASH_MEMO' || svc === 'INVOICE') return 'MEMO';
  const p = String(paperSize || 'A4').trim().toUpperCase();
  return ['A4', 'A3', 'LEGAL', 'LETTER', '4R', '5R', '6R', '8R'].includes(p) ? p : 'A4';
}

export function normalizeDocumentPaper(paperSize?: string): string {
  const p = String(paperSize || 'A4').trim().toUpperCase();
  return ['A4', 'LEGAL', 'LETTER'].includes(p) ? p : 'A4';
}

/** Sheets the printer must run for a design order (10 cards / A4 sheet). */
export function designSheets(serviceType: string, copyCount: number): number {
  const copies = Math.max(1, Math.floor(copyCount) || 1);
  return String(serviceType || '').toUpperCase() === 'VISITING_CARD'
    ? Math.ceil(copies / 10) : copies;
}

/** All design services / document types the pricing table must expose. */
export const DESIGN_SERVICES = [
  'VISITING_CARD', 'ID_CARD_STUDENT', 'ID_CARD_OFFICE', 'BANNER', 'POSTER',
  'LEAFLET', 'WEDDING_CARD', 'MILAD_CARD', 'CASH_MEMO', 'INVOICE',
] as const;
export const DOCUMENT_TYPES = [
  'CV_RESUME', 'BIODATA', 'LEGAL_DEED', 'AFFIDAVIT', 'GENERAL_TYPING',
  'GOVT_FORM',
] as const;

/**
 * Unit price actually charged for a design service: the order flow
 * normalizes the paper first (banner -> A3, visiting card -> A4 sheet,
 * ID -> CR80, memo -> MEMO), so display pricing must do the same or
 * the shown price differs from the charged price.
 */
export function designChargedUnitPrice(serviceType: string, doubleSide?: boolean, baseOverride?: number | null): number {
  return designUnitPrice(serviceType, normalizeDesignPaper(serviceType), doubleSide, baseOverride);
}
export function designChargedTotal(serviceType: string, copyCount: number, doubleSide?: boolean, baseOverride?: number | null) {
  return designTotal(serviceType, copyCount, normalizeDesignPaper(serviceType), doubleSide, baseOverride);
}

export interface TemplatePriceKey {
  table: 'design' | 'document';
  key: string;
}

const DESIGN_TEMPLATE_KEYS: Record<string, string> = {
  'visiting-card': 'VISITING_CARD',
  'id-card-student': 'ID_CARD_STUDENT',
  'id-card-office': 'ID_CARD_OFFICE',
  'id-card-member': 'ID_CARD_OFFICE',
  'shop-signboard': 'BANNER',
  'invitation-wedding': 'WEDDING_CARD',
  'invitation-milad': 'MILAD_CARD',
  'cash-memo': 'CASH_MEMO',
  invoice: 'INVOICE',
};

/**
 * Which admin-panel price a library template is charged at. Designs are
 * priced per piece, documents per page; anything without a price of its
 * own uses the general typing rate. GET /v1/templates/:slug returns this
 * key so the customer page shows the same row the order is charged with.
 */
export function templatePriceKey(template: {
  category?: unknown;
  subcategory?: unknown;
}): TemplatePriceKey {
  const category = String(template?.category ?? '').toLowerCase();
  const sub = String(template?.subcategory ?? '').toLowerCase();
  if (category === 'design') {
    const key =
      DESIGN_TEMPLATE_KEYS[sub] ??
      (sub.startsWith('banner-') ? 'BANNER'
        : sub.startsWith('poster-') ? 'POSTER'
          : sub.startsWith('leaflet-') ? 'LEAFLET'
            : null);
    if (key) return { table: 'design', key };
  }
  if (category === 'cv') {
    return { table: 'document', key: sub === 'marriage-biodata' ? 'BIODATA' : 'CV_RESUME' };
  }
  if (category === 'legal') {
    return { table: 'document', key: sub.startsWith('affidavit') ? 'AFFIDAVIT' : 'LEGAL_DEED' };
  }
  return { table: 'document', key: 'GENERAL_TYPING' };
}

/**
 * Template-library order total. Design prices have no colour rate (and no
 * minimum: the admin price times the quantity); documents charge the usual
 * colour rate on one page.
 */
export function templateTotal(
  template: { category?: unknown; subcategory?: unknown },
  copyCount: number,
  isColor: boolean | undefined,
  prices: {
    designPrices: Record<string, number>;
    documentPrices: Record<string, number>;
  },
) {
  const { table, key } = templatePriceKey(template);
  const priced =
    table === 'design'
      ? designChargedTotal(key, copyCount, false, prices.designPrices[key])
      : documentTotal(key, 1, copyCount, isColor, prices.documentPrices[key]);
  return {
    unitPrice: priced.unitPrice,
    copyCount: priced.copyCount,
    totalAmount: priced.totalAmount,
  };
}

/** Env-seeded initial base price (used once, when the Config row is
 *  first created; after that the DB value is authoritative). */
export function envDesignBase(serviceType: string): number {
  const key = String(serviceType || '').toUpperCase();
  return num(`PRICE_DESIGN_${key}`, DESIGN_BASE[key] ?? 20);
}
export function envDocumentBase(docType: string): number {
  const key = String(docType || '').toUpperCase();
  return num(`PRICE_DOC_${key}`, DOC_BASE[key] ?? 30);
}
