"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TemplatesService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const templates_util_1 = require("./templates.util");
const LIST_SELECT = {
    id: true,
    slug: true,
    category: true,
    subcategory: true,
    language: true,
    title: true,
    description: true,
    paper: true,
    orientation: true,
    font: true,
    active: true,
    version: true,
    source: true,
    createdAt: true,
    updatedAt: true,
};
let TemplatesService = class TemplatesService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    get templates() {
        return this.prisma.template;
    }
    async list(query) {
        const { page, limit, skip } = (0, templates_util_1.parsePagination)(query.page, query.limit);
        const where = (0, templates_util_1.buildTemplateWhere)(query);
        const facetWhere = (0, templates_util_1.buildTemplateWhere)(query, { ignoreCategory: true });
        const [data, total, grouped] = await Promise.all([
            this.templates.findMany({
                where,
                select: LIST_SELECT,
                orderBy: [{ category: 'asc' }, { subcategory: 'asc' }, { title: 'asc' }],
                skip,
                take: limit,
            }),
            this.templates.count({ where }),
            this.templates.groupBy({
                by: ['category'],
                where: facetWhere,
                _count: { _all: true },
            }),
        ]);
        const byCategory = {};
        for (const row of grouped)
            byCategory[row.category] = row._count._all;
        return { data, ...(0, templates_util_1.paginationMeta)(total, page, limit), counts: { total, byCategory } };
    }
    async categories() {
        const grouped = await this.templates.groupBy({
            by: ['category', 'subcategory', 'language'],
            where: { active: true },
            _count: { _all: true },
            orderBy: [{ category: 'asc' }, { subcategory: 'asc' }, { language: 'asc' }],
        });
        const tree = {};
        let total = 0;
        for (const row of grouped) {
            const count = row._count._all;
            total += count;
            const cat = (tree[row.category] ??= { total: 0, subcategories: {} });
            const sub = (cat.subcategories[row.subcategory] ??= { total: 0, languages: {} });
            cat.total += count;
            sub.total += count;
            sub.languages[row.language] = (sub.languages[row.language] ?? 0) + count;
        }
        return { total, categories: tree };
    }
    async getBySlug(slug) {
        const template = await this.templates.findFirst({
            where: { slug, active: true },
        });
        if (!template)
            throw new common_1.NotFoundException(`Template "${slug}" not found`);
        return template;
    }
    assertValid(input, partial = false) {
        const errors = (0, templates_util_1.validateTemplateInput)(input, { partial });
        if (errors.length) {
            throw new common_1.BadRequestException({ message: 'Invalid template', errors });
        }
    }
    withDefaults(input, source) {
        return {
            slug: input.slug,
            category: input.category,
            subcategory: input.subcategory,
            language: input.language ?? 'bn',
            title: input.title,
            description: input.description ?? '',
            fields: input.fields,
            body: input.body,
            style: input.style ?? '',
            paper: input.paper ?? 'A4',
            orientation: input.orientation ?? 'portrait',
            margins: input.margins ?? { top: 20, right: 20, bottom: 20, left: 20 },
            font: input.font ?? (input.language === 'en' ? 'Times New Roman' : 'Hind Siliguri'),
            active: input.active ?? true,
            version: input.version ?? 1,
            source: input.source ?? source,
        };
    }
    async create(input) {
        this.assertValid(input);
        const existing = await this.templates.findUnique({
            where: { slug: input.slug },
            select: { id: true },
        });
        if (existing) {
            throw new common_1.ConflictException(`Template slug "${input.slug}" already exists`);
        }
        return this.templates.create({ data: this.withDefaults(input, 'admin') });
    }
    async update(id, input) {
        const existing = await this.templates.findUnique({ where: { id } });
        if (!existing)
            throw new common_1.NotFoundException(`Template ${id} not found`);
        const merged = { ...existing, ...input };
        this.assertValid(merged);
        if (input.slug && input.slug !== existing.slug) {
            const clash = await this.templates.findUnique({
                where: { slug: input.slug },
                select: { id: true },
            });
            if (clash) {
                throw new common_1.ConflictException(`Template slug "${input.slug}" already exists`);
            }
        }
        const { id: _id, createdAt: _c, updatedAt: _u, ...data } = merged;
        return this.templates.update({
            where: { id },
            data: { ...data, version: (existing.version ?? 1) + 1 },
        });
    }
    async remove(id) {
        const existing = await this.templates.findUnique({
            where: { id },
            select: { id: true, slug: true },
        });
        if (!existing)
            throw new common_1.NotFoundException(`Template ${id} not found`);
        await this.templates.delete({ where: { id } });
        return { deleted: true, id: existing.id, slug: existing.slug };
    }
    async duplicate(id) {
        const existing = await this.templates.findUnique({ where: { id } });
        if (!existing)
            throw new common_1.NotFoundException(`Template ${id} not found`);
        const siblings = await this.templates.findMany({
            where: { slug: { startsWith: `${existing.slug}-copy` } },
            select: { slug: true },
        });
        const slug = (0, templates_util_1.duplicateSlug)(existing.slug, new Set(siblings.map((s) => s.slug)));
        const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = existing;
        return this.templates.create({
            data: {
                ...rest,
                slug,
                title: `${existing.title} (Copy)`.slice(0, 200),
                active: false,
                version: 1,
                source: 'admin',
            },
        });
    }
    async exportAll() {
        const rows = await this.templates.findMany({
            orderBy: [{ category: 'asc' }, { slug: 'asc' }],
        });
        return {
            exportedAt: new Date().toISOString(),
            count: rows.length,
            templates: rows.map((row) => (0, templates_util_1.toExportTemplate)(row)),
        };
    }
    async importMany(items) {
        if (!Array.isArray(items)) {
            throw new common_1.BadRequestException('templates must be an array');
        }
        const errors = [];
        const valid = [];
        const seen = new Set();
        for (const item of items) {
            const input = item;
            const rowErrors = (0, templates_util_1.validateTemplateInput)(input);
            if (input.slug && seen.has(input.slug)) {
                rowErrors.push(`duplicate slug "${input.slug}" in import payload`);
            }
            if (rowErrors.length) {
                errors.push({ slug: input.slug ?? null, errors: rowErrors });
            }
            else {
                seen.add(input.slug);
                valid.push(input);
            }
        }
        const existing = valid.length
            ? await this.templates.findMany({
                where: { slug: { in: valid.map((t) => t.slug) } },
                select: { slug: true },
            })
            : [];
        const existingSlugs = new Set(existing.map((r) => r.slug));
        let created = 0;
        let updated = 0;
        const CHUNK = 100;
        for (let i = 0; i < valid.length; i += CHUNK) {
            const chunk = valid.slice(i, i + CHUNK);
            await this.prisma.$transaction(chunk.map((input) => {
                const data = this.withDefaults(input, 'admin');
                return this.templates.upsert({
                    where: { slug: input.slug },
                    create: data,
                    update: data,
                });
            }));
            for (const input of chunk) {
                if (existingSlugs.has(input.slug))
                    updated++;
                else
                    created++;
            }
        }
        return {
            imported: created + updated,
            created,
            updated,
            failed: errors.length,
            errors,
        };
    }
};
exports.TemplatesService = TemplatesService;
exports.TemplatesService = TemplatesService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], TemplatesService);
//# sourceMappingURL=templates.service.js.map