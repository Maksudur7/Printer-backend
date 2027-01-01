"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DOCUMENT_TYPES = exports.DESIGN_SERVICES = exports.DOC_BASE = exports.DESIGN_BASE = void 0;
exports.designUnitPrice = designUnitPrice;
exports.designTotal = designTotal;
exports.documentTotal = documentTotal;
exports.designMinQuantity = designMinQuantity;
exports.normalizeDesignPaper = normalizeDesignPaper;
exports.normalizeDocumentPaper = normalizeDocumentPaper;
exports.designSheets = designSheets;
exports.designChargedUnitPrice = designChargedUnitPrice;
exports.designChargedTotal = designChargedTotal;
exports.templatePriceKey = templatePriceKey;
exports.templateTotal = templateTotal;
exports.envDesignBase = envDesignBase;
exports.envDocumentBase = envDocumentBase;
const money_1 = require("../../common/money");
const num = (k, d) => {
    const v = parseFloat(process.env[k] || '');
    return Number.isFinite(v) && v > 0 ? v : d;
};
exports.DESIGN_BASE = {
    VISITING_CARD: 2.5, ID_CARD_STUDENT: 50, ID_CARD_OFFICE: 50,
    BANNER: 300, POSTER: 100, LEAFLET: 5, WEDDING_CARD: 30,
    MILAD_CARD: 10, CASH_MEMO: 5, INVOICE: 5,
};
const PAPER_MULT = {
    A4: 1, A3: 2, LEGAL: 1.3, LETTER: 1, '4R': 0.8, '5R': 1, '6R': 1.4, '8R': 2.2,
};
function designUnitPrice(serviceType, paperSize, doubleSide, baseOverride) {
    const key = String(serviceType || '').toUpperCase();
    const base = baseOverride && baseOverride > 0
        ? baseOverride
        : num(`PRICE_DESIGN_${key}`, exports.DESIGN_BASE[key] ?? 20);
    const mult = PAPER_MULT[String(paperSize || 'A4').toUpperCase()] ?? 1;
    return (0, money_1.mulRate)((0, money_1.mulRate)(base, mult), doubleSide ? 1.6 : 1);
}
function designTotal(serviceType, copyCount, paperSize, doubleSide, baseOverride) {
    const copies = Math.min(10000, Math.max(1, Math.floor(copyCount) || 1));
    const unitPrice = designUnitPrice(serviceType, paperSize, doubleSide, baseOverride);
    return { unitPrice, copyCount: copies, totalAmount: (0, money_1.mulQty)(unitPrice, copies) };
}
exports.DOC_BASE = {
    CV_RESUME: 50, BIODATA: 50, LEGAL_DEED: 200, AFFIDAVIT: 150,
    GENERAL_TYPING: 30, GOVT_FORM: 50,
};
function documentTotal(docType, pageCount, copyCount, isColor, baseOverride) {
    const key = String(docType || '').toUpperCase();
    const pages = Math.min(500, Math.max(1, Math.floor(pageCount) || 1));
    const copies = Math.min(1000, Math.max(1, Math.floor(copyCount) || 1));
    const base = baseOverride && baseOverride > 0
        ? baseOverride
        : num(`PRICE_DOC_${key}`, exports.DOC_BASE[key] ?? 30);
    const unitPrice = (0, money_1.mulRate)(base, isColor ? 1.5 : 1);
    return { unitPrice, pageCount: pages, copyCount: copies,
        totalAmount: (0, money_1.mulQty)(unitPrice, pages * copies) };
}
const DESIGN_MIN_QTY = {
    VISITING_CARD: 100, CASH_MEMO: 50, INVOICE: 50, LEAFLET: 100,
    MILAD_CARD: 50, WEDDING_CARD: 50,
};
function designMinQuantity(serviceType) {
    return DESIGN_MIN_QTY[String(serviceType || '').toUpperCase()] ?? 1;
}
function normalizeDesignPaper(serviceType, paperSize) {
    const svc = String(serviceType || '').toUpperCase();
    if (svc === 'VISITING_CARD')
        return 'A4';
    if (svc.startsWith('ID_CARD'))
        return 'CR80';
    if (svc === 'BANNER')
        return 'A3';
    if (svc === 'CASH_MEMO' || svc === 'INVOICE')
        return 'MEMO';
    const p = String(paperSize || 'A4').trim().toUpperCase();
    return ['A4', 'A3', 'LEGAL', 'LETTER', '4R', '5R', '6R', '8R'].includes(p) ? p : 'A4';
}
function normalizeDocumentPaper(paperSize) {
    const p = String(paperSize || 'A4').trim().toUpperCase();
    return ['A4', 'LEGAL', 'LETTER'].includes(p) ? p : 'A4';
}
function designSheets(serviceType, copyCount) {
    const copies = Math.max(1, Math.floor(copyCount) || 1);
    return String(serviceType || '').toUpperCase() === 'VISITING_CARD'
        ? Math.ceil(copies / 10) : copies;
}
exports.DESIGN_SERVICES = [
    'VISITING_CARD', 'ID_CARD_STUDENT', 'ID_CARD_OFFICE', 'BANNER', 'POSTER',
    'LEAFLET', 'WEDDING_CARD', 'MILAD_CARD', 'CASH_MEMO', 'INVOICE',
];
exports.DOCUMENT_TYPES = [
    'CV_RESUME', 'BIODATA', 'LEGAL_DEED', 'AFFIDAVIT', 'GENERAL_TYPING',
    'GOVT_FORM',
];
function designChargedUnitPrice(serviceType, doubleSide, baseOverride) {
    return designUnitPrice(serviceType, normalizeDesignPaper(serviceType), doubleSide, baseOverride);
}
function designChargedTotal(serviceType, copyCount, doubleSide, baseOverride) {
    return designTotal(serviceType, copyCount, normalizeDesignPaper(serviceType), doubleSide, baseOverride);
}
const DESIGN_TEMPLATE_KEYS = {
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
function templatePriceKey(template) {
    const category = String(template?.category ?? '').toLowerCase();
    const sub = String(template?.subcategory ?? '').toLowerCase();
    if (category === 'design') {
        const key = DESIGN_TEMPLATE_KEYS[sub] ??
            (sub.startsWith('banner-') ? 'BANNER'
                : sub.startsWith('poster-') ? 'POSTER'
                    : sub.startsWith('leaflet-') ? 'LEAFLET'
                        : null);
        if (key)
            return { table: 'design', key };
    }
    if (category === 'cv') {
        return { table: 'document', key: sub === 'marriage-biodata' ? 'BIODATA' : 'CV_RESUME' };
    }
    if (category === 'legal') {
        return { table: 'document', key: sub.startsWith('affidavit') ? 'AFFIDAVIT' : 'LEGAL_DEED' };
    }
    return { table: 'document', key: 'GENERAL_TYPING' };
}
function templateTotal(template, copyCount, isColor, prices) {
    const { table, key } = templatePriceKey(template);
    const priced = table === 'design'
        ? designChargedTotal(key, copyCount, false, prices.designPrices[key])
        : documentTotal(key, 1, copyCount, isColor, prices.documentPrices[key]);
    return {
        unitPrice: priced.unitPrice,
        copyCount: priced.copyCount,
        totalAmount: priced.totalAmount,
    };
}
function envDesignBase(serviceType) {
    const key = String(serviceType || '').toUpperCase();
    return num(`PRICE_DESIGN_${key}`, exports.DESIGN_BASE[key] ?? 20);
}
function envDocumentBase(docType) {
    const key = String(docType || '').toUpperCase();
    return num(`PRICE_DOC_${key}`, exports.DOC_BASE[key] ?? 30);
}
//# sourceMappingURL=design-pricing.js.map