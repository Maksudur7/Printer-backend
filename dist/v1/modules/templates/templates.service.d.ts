import { StorageService } from '../../shared/storage/storage.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { TemplateInput, TemplateListQuery } from './templates.util';
export interface TemplateRow {
    id: string;
    slug: string;
    title: string;
    version: number;
    [key: string]: unknown;
}
export declare class TemplatesService {
    private readonly prisma;
    private readonly storage?;
    constructor(prisma: PrismaService, storage?: StorageService | undefined);
    private withPreview;
    private get templates();
    list(query: TemplateListQuery & {
        page?: string;
        limit?: string;
    }): Promise<{
        counts: {
            total: number;
            byCategory: Record<string, number>;
        };
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        hasNext: boolean;
        hasPrev: boolean;
        data: any[];
    }>;
    categories(includeInactive?: boolean): Promise<{
        total: number;
        categories: Record<string, {
            total: number;
            subcategories: Record<string, {
                total: number;
                languages: Record<string, number>;
            }>;
        }>;
    }>;
    getBySlug(slug: string): Promise<any>;
    getById(id: string): Promise<any>;
    picks(kindId: string, language?: string): Promise<{
        data: any[];
    }>;
    setFeatured(id: string, featured: unknown): Promise<any>;
    private assertValid;
    private withDefaults;
    private cleanMarkup;
    uploadPhoto(file: any): Promise<{
        key: string;
        width: number;
        height: number;
    }>;
    create(rawInput: TemplateInput): Promise<TemplateRow>;
    update(id: string, rawInput: TemplateInput): Promise<TemplateRow>;
    remove(id: string): Promise<{
        deleted: boolean;
        id: string;
        slug: string;
    }>;
    duplicate(id: string): Promise<TemplateRow>;
    uploadAsset(file: any, body?: Record<string, any>): Promise<any>;
    exportAll(): Promise<{
        exportedAt: string;
        count: number;
        templates: {
            [x: string]: unknown;
        }[];
    }>;
    importMany(items: Record<string, unknown>[]): Promise<{
        imported: number;
        created: number;
        updated: number;
        failed: number;
        errors: {
            slug: string | null;
            errors: string[];
        }[];
    }>;
}
