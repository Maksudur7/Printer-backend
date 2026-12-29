export declare const DESIGN_BASE: Record<string, number>;
export declare function designUnitPrice(serviceType: string, paperSize?: string, doubleSide?: boolean, baseOverride?: number | null): number;
export declare function designTotal(serviceType: string, copyCount: number, paperSize?: string, doubleSide?: boolean, baseOverride?: number | null): {
    unitPrice: number;
    copyCount: number;
    totalAmount: number;
};
export declare const DOC_BASE: Record<string, number>;
export declare function documentTotal(docType: string, pageCount: number, copyCount: number, isColor?: boolean, baseOverride?: number | null): {
    unitPrice: number;
    pageCount: number;
    copyCount: number;
    totalAmount: number;
};
export declare function designMinQuantity(serviceType: string): number;
export declare function normalizeDesignPaper(serviceType: string, paperSize?: string): string;
export declare function normalizeDocumentPaper(paperSize?: string): string;
export declare function designSheets(serviceType: string, copyCount: number): number;
export declare const DESIGN_SERVICES: readonly ["VISITING_CARD", "ID_CARD_STUDENT", "ID_CARD_OFFICE", "BANNER", "POSTER", "LEAFLET", "WEDDING_CARD", "MILAD_CARD", "CASH_MEMO", "INVOICE"];
export declare const DOCUMENT_TYPES: readonly ["CV_RESUME", "BIODATA", "LEGAL_DEED", "AFFIDAVIT", "GENERAL_TYPING", "GOVT_FORM"];
export declare function designChargedUnitPrice(serviceType: string, doubleSide?: boolean, baseOverride?: number | null): number;
export declare function designChargedTotal(serviceType: string, copyCount: number, doubleSide?: boolean, baseOverride?: number | null): {
    unitPrice: number;
    copyCount: number;
    totalAmount: number;
};
export interface TemplatePriceKey {
    table: 'design' | 'document';
    key: string;
}
export declare function templatePriceKey(template: {
    category?: unknown;
    subcategory?: unknown;
}): TemplatePriceKey;
export declare function templateTotal(template: {
    category?: unknown;
    subcategory?: unknown;
}, copyCount: number, isColor: boolean | undefined, prices: {
    designPrices: Record<string, number>;
    documentPrices: Record<string, number>;
}): {
    unitPrice: number;
    copyCount: number;
    totalAmount: number;
};
export declare function envDesignBase(serviceType: string): number;
export declare function envDocumentBase(docType: string): number;
