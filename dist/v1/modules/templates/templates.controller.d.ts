import { TemplatesService } from './templates.service';
import { CreateTemplateDto, ImportTemplatesDto, UpdateTemplateDto } from './dto/template.dto';
export declare class TemplatesController {
    private readonly templatesService;
    constructor(templatesService: TemplatesService);
    list(category?: string, subcategory?: string, language?: string, q?: string, page?: string, limit?: string): Promise<{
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
        data: (Record<string, any> & {
            id: string;
            slug: string;
            version: number;
        })[];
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
    exportAll(): Promise<{
        exportedAt: string;
        count: number;
        templates: {
            [x: string]: unknown;
        }[];
    }>;
    getBySlug(slug: string): Promise<Record<string, any> & {
        id: string;
        slug: string;
        version: number;
    }>;
    create(dto: CreateTemplateDto): Promise<Record<string, any> & {
        id: string;
        slug: string;
        version: number;
    }>;
    importMany(dto: ImportTemplatesDto): Promise<{
        imported: number;
        created: number;
        updated: number;
        failed: number;
        errors: {
            slug: string | null;
            errors: string[];
        }[];
    }>;
    update(id: string, dto: UpdateTemplateDto): Promise<Record<string, any> & {
        id: string;
        slug: string;
        version: number;
    }>;
    remove(id: string): Promise<{
        deleted: boolean;
        id: string;
        slug: string;
    }>;
    duplicate(id: string): Promise<Record<string, any> & {
        id: string;
        slug: string;
        version: number;
    }>;
}
