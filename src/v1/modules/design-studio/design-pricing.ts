/** Server-side design/document pricing. Client unitPrice is ignored. */
const num = (k: string, d: number) => {
  const v = parseFloat(process.env[k] || '');
  return Number.isFinite(v) && v > 0 ? v : d;
};

// Per-copy BDT by design service (env override: PRICE_DESIGN_<TYPE>)
const DESIGN_BASE: Record<string, number> = {
  VISITING_CARD: 2.5, ID_CARD_STUDENT: 50, ID_CARD_OFFICE: 50,
  BANNER: 300, POSTER: 100, LEAFLET: 5, WEDDING_CARD: 30,
  MILAD_CARD: 10, CASH_MEMO: 5, INVOICE: 5,
};
const PAPER_MULT: Record<string, number> = {
  A4: 1, A3: 2, LEGAL: 1.3, LETTER: 1, '4R': 0.8, '5R': 1, '6R': 1.4, '8R': 2.2,
};

export function designUnitPrice(serviceType: string, paperSize?: string, doubleSide?: boolean): number {
  const key = String(serviceType || '').toUpperCase();
  const base = num(`PRICE_DESIGN_${key}`, DESIGN_BASE[key] ?? 20);
  const mult = PAPER_MULT[String(paperSize || 'A4').toUpperCase()] ?? 1;
  return Math.round(base * mult * (doubleSide ? 1.6 : 1) * 100) / 100;
}

export function designTotal(serviceType: string, copyCount: number, paperSize?: string, doubleSide?: boolean) {
  const copies = Math.min(10000, Math.max(1, Math.floor(copyCount) || 1));
  const unitPrice = designUnitPrice(serviceType, paperSize, doubleSide);
  return { unitPrice, copyCount: copies, totalAmount: Math.round(unitPrice * copies * 100) / 100 };
}

// Per-page BDT by document type
const DOC_BASE: Record<string, number> = {
  CV_RESUME: 50, BIODATA: 50, LEGAL_DEED: 200, AFFIDAVIT: 150,
  GENERAL_TYPING: 30, GOVT_FORM: 50,
};

export function documentTotal(docType: string, pageCount: number, copyCount: number, isColor?: boolean) {
  const key = String(docType || '').toUpperCase();
  const pages = Math.min(500, Math.max(1, Math.floor(pageCount) || 1));
  const copies = Math.min(1000, Math.max(1, Math.floor(copyCount) || 1));
  const unitPrice = num(`PRICE_DOC_${key}`, DOC_BASE[key] ?? 30) * (isColor ? 1.5 : 1);
  return { unitPrice, pageCount: pages, copyCount: copies,
    totalAmount: Math.round(unitPrice * pages * copies * 100) / 100 };
}
