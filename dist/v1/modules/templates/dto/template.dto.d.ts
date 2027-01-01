export declare class CreateTemplateDto {
    slug: string;
    category: string;
    subcategory: string;
    language?: string;
    title: string;
    description?: string;
    fields: unknown[];
    body: string;
    style?: string;
    paper?: string;
    orientation?: string;
    margins?: Record<string, number>;
    font?: string;
    active?: boolean;
    featured?: boolean;
    version?: number;
    source?: string;
}
export declare class UpdateTemplateDto {
    slug?: string;
    category?: string;
    subcategory?: string;
    language?: string;
    title?: string;
    description?: string;
    fields?: unknown[];
    body?: string;
    style?: string;
    paper?: string;
    orientation?: string;
    margins?: Record<string, number>;
    font?: string;
    active?: boolean;
    featured?: boolean;
    version?: number;
    source?: string;
}
export declare class FeaturedTemplateDto {
    featured: boolean;
}
export declare class ImportTemplatesDto {
    templates: Record<string, unknown>[];
}
