import { PrismaService } from '../../shared/prisma/prisma.service';
import { TemplateInput, TemplateListQuery } from './templates.util';
type TemplateRow = Record<string, any> & {
    id: string;
    slug: string;
    version: number;
};
export declare class TemplatesService {
    private readonly prisma;
    constructor(prisma: PrismaService);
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
        data: TemplateRow[];
    }>;
    categories(): Promise<{
        total: number;
        categories: Record<string, {
            total: number;
            subcategories: Record<string, {
                total: number;
                languages: Record<string, number>;
            }>;
        }>;
    }>;
    getBySlug(slug: string): Promise<TemplateRow>;
    private assertValid;
    private withDefaults;
    create(input: TemplateInput): Promise<TemplateRow>;
    update(id: string, input: TemplateInput): Promise<TemplateRow>;
    remove(id: string): Promise<{
        deleted: boolean;
        id: string;
        slug: string;
    }>;
    duplicate(id: string): Promise<TemplateRow>;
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
export {};
