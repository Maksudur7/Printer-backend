export declare const TEMPLATE_CATEGORIES: readonly ["cv", "application", "letter", "legal", "official", "design"];
export declare const TEMPLATE_LANGUAGES: readonly ["bn", "en"];
export declare const TEMPLATE_PAPERS: readonly ["A4", "Legal", "A5", "Letter", "Card", "Banner", "Poster"];
export declare const TEMPLATE_ORIENTATIONS: readonly ["portrait", "landscape"];
export declare const TEMPLATE_SOURCES: readonly ["builtin", "admin"];
export declare const TEMPLATE_BODY_MAX = 1500000;
export declare const TEMPLATE_FIELD_TYPES: readonly ["text", "textarea", "date", "number", "tel", "email", "select", "checkbox", "image", "style"];
export declare const TEMPLATE_PHOTO_KEY_RE: RegExp;
export declare const TEMPLATE_STYLE_VALUE_RE: RegExp;
export interface TemplateField {
    key: string;
    label: string;
    type: string;
    required: boolean;
    placeholder: string;
    options?: string[];
}
export interface TemplateInput {
    slug?: string;
    category?: string;
    subcategory?: string;
    language?: string;
    title?: string;
    description?: string;
    fields?: unknown;
    body?: string;
    style?: string;
    paper?: string;
    orientation?: string;
    margins?: unknown;
    font?: string;
    active?: boolean;
    featured?: boolean;
    assetPath?: string | null;
    assetKind?: string | null;
    version?: number;
    source?: string;
}
export declare function normalizeSlug(raw: string): string;
export declare function extractPlaceholders(body: string): string[];
export declare function validateFields(fields: unknown, body?: string): string[];
export declare function validateMargins(margins: unknown): string[];
export declare function validateTemplateInput(input: TemplateInput, opts?: {
    partial?: boolean;
}): string[];
export declare function parsePagination(pageRaw?: string | number, limitRaw?: string | number): {
    page: number;
    limit: number;
    skip: number;
};
export declare function paginationMeta(total: number, page: number, limit: number): {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
};
export interface TemplateListQuery {
    kind?: string;
    category?: string;
    subcategory?: string;
    language?: string;
    q?: string;
    includeInactive?: boolean;
    active?: boolean;
}
export declare function parseBooleanQuery(raw?: string | boolean): boolean | undefined;
export declare function buildTemplateWhere(query: TemplateListQuery, opts?: {
    publicOnly?: boolean;
    ignoreCategory?: boolean;
}): Record<string, unknown>;
export declare function duplicateSlug(base: string, taken: ReadonlySet<string>): string;
export declare function toExportTemplate<T extends Record<string, unknown>>(row: T): {
    [x: string]: unknown;
};
export declare function validateTemplateValues(fields: unknown, values: unknown): {
    values: Record<string, string>;
    errors: string[];
};
