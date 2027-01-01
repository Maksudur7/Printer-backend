import { TemplatesService } from './templates.service';
import { CreateTemplateDto, FeaturedTemplateDto, ImportTemplatesDto, UpdateTemplateDto } from './dto/template.dto';
export declare class TemplatesController {
    private readonly templatesService;
    constructor(templatesService: TemplatesService);
    list(req: any, category?: string, subcategory?: string, language?: string, q?: string, page?: string, limit?: string, includeInactive?: string, active?: string, kind?: string): Promise<{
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
    picks(kind?: string, language?: string): Promise<{
        data: any[];
    }>;
    categories(req: any, includeInactive?: string): Promise<{
        total: number;
        categories: Record<string, {
            total: number;
            subcategories: Record<string, {
                total: number;
                languages: Record<string, number>;
            }>;
        }>;
    }>;
    private assertAdminView;
    getById(id: string): Promise<any>;
    exportAll(): Promise<{
        exportedAt: string;
        count: number;
        templates: {
            [x: string]: unknown;
        }[];
    }>;
    getBySlug(slug: string): Promise<any>;
    create(dto: CreateTemplateDto): Promise<import("./templates.service").TemplateRow>;
    uploadPhoto(file: Express.Multer.File): Promise<{
        key: string;
        width: number;
        height: number;
    }>;
    uploadAsset(file: Express.Multer.File, body: Record<string, unknown>): Promise<any>;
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
    update(id: string, dto: UpdateTemplateDto): Promise<import("./templates.service").TemplateRow>;
    remove(id: string): Promise<{
        deleted: boolean;
        id: string;
        slug: string;
    }>;
    setFeatured(id: string, dto: FeaturedTemplateDto): Promise<any>;
    duplicate(id: string): Promise<import("./templates.service").TemplateRow>;
}
