"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TemplatesService = void 0;
const common_1 = require("@nestjs/common");
const crypto = __importStar(require("crypto"));
const sharp_1 = __importDefault(require("sharp"));
const storage_service_1 = require("../../shared/storage/storage.service");
const design_pricing_1 = require("../design-studio/design-pricing");
const template_asset_util_1 = require("./template-asset.util");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const templates_util_1 = require("./templates.util");
const template_kinds_1 = require("./template-kinds");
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
    featured: true,
    assetPath: true,
    assetKind: true,
    version: true,
    source: true,
    createdAt: true,
    updatedAt: true,
};
let TemplatesService = class TemplatesService {
    prisma;
    storage;
    constructor(prisma, storage) {
        this.prisma = prisma;
        this.storage = storage;
    }
    withPreview(row) {
        if (!row?.assetPath || !this.storage)
            return { ...row, previewUrl: null };
        try {
            return {
                ...row,
                previewUrl: this.storage.getSignedUrl(row.assetPath, 7 * 24 * 3600),
            };
        }
        catch {
            return { ...row, previewUrl: null };
        }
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
                orderBy: [
                    { featured: 'desc' },
                    { category: 'asc' },
                    { subcategory: 'asc' },
                    { title: 'asc' },
                ],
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
        return {
            data: data.map((row) => this.withPreview(row)),
            ...(0, templates_util_1.paginationMeta)(total, page, limit),
            counts: { total, byCategory },
        };
    }
    async categories(includeInactive = false) {
        const grouped = await this.templates.groupBy({
            by: ['category', 'subcategory', 'language'],
            where: includeInactive ? {} : { active: true },
            _count: { _all: true },
            orderBy: [
                { category: 'asc' },
                { subcategory: 'asc' },
                { language: 'asc' },
            ],
        });
        const tree = {};
        let total = 0;
        for (const row of grouped) {
            const count = row._count._all;
            total += count;
            const cat = (tree[row.category] ??= {
                total: 0,
                subcategories: {},
            });
            const sub = (cat.subcategories[row.subcategory] ??= {
                total: 0,
                languages: {},
            });
            cat.total += count;
            sub.total += count;
            sub.languages[row.language] =
                (sub.languages[row.language] ?? 0) + count;
        }
        return { total, categories: tree };
    }
    async getBySlug(slug) {
        const template = await this.templates.findFirst({
            where: { slug, active: true },
        });
        if (!template)
            throw new common_1.NotFoundException(`Template "${slug}" not found`);
        return {
            ...this.withPreview(template),
            priceKey: (0, design_pricing_1.templatePriceKey)(template),
        };
    }
    async getById(id) {
        const template = await this.templates.findUnique({ where: { id } });
        if (!template)
            throw new common_1.NotFoundException(`Template ${id} not found`);
        return this.withPreview(template);
    }
    async picks(kindId, language) {
        const kind = Object.hasOwn(template_kinds_1.TEMPLATE_KINDS, kindId)
            ? template_kinds_1.TEMPLATE_KINDS[kindId]
            : undefined;
        if (!kind)
            throw new common_1.NotFoundException(`Template kind "${kindId}" not found`);
        const lang = language === 'en' ? 'en' : 'bn';
        const slugs = (0, template_kinds_1.kindPicks)(kind, lang);
        const where = { active: true, language: lang, ...(0, template_kinds_1.kindWhere)(kind) };
        const find = (extra) => this.templates.findMany({
            where: { ...where, ...extra },
            select: LIST_SELECT,
            orderBy: [{ subcategory: 'asc' }, { title: 'asc' }],
            take: template_kinds_1.PICKS_SHOWN,
        });
        const [starred, ours] = await Promise.all([
            find({ featured: true }),
            find({ featured: false, slug: { in: slugs } }),
        ]);
        ours.sort((a, b) => slugs.indexOf(a.slug) - slugs.indexOf(b.slug));
        let rows = [...starred, ...ours].slice(0, template_kinds_1.PICKS_SHOWN);
        if (rows.length < template_kinds_1.PICKS_SHOWN) {
            const others = await find({
                slug: { notIn: rows.map((r) => r.slug) },
            });
            rows = [...rows, ...others].slice(0, template_kinds_1.PICKS_SHOWN);
        }
        return { data: rows.map((row) => this.withPreview(row)) };
    }
    async setFeatured(id, featured) {
        if (typeof featured !== 'boolean') {
            throw new common_1.BadRequestException('featured must be true or false');
        }
        const existing = await this.templates.findUnique({
            where: { id },
            select: { id: true },
        });
        if (!existing)
            throw new common_1.NotFoundException(`Template ${id} not found`);
        const updated = await this.templates.update({
            where: { id },
            data: { featured },
        });
        return this.withPreview(updated);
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
            font: input.font ??
                (input.language === 'en' ? 'Times New Roman' : 'Hind Siliguri'),
            active: input.active ?? true,
            featured: input.featured ?? false,
            assetPath: input.assetPath ?? null,
            assetKind: input.assetKind ?? null,
            version: input.version ?? 1,
            source: input.source ?? source,
        };
    }
    cleanMarkup(input) {
        return typeof input.body === 'string'
            ? { ...input, body: (0, template_asset_util_1.sanitizeTemplateMarkup)(input.body) }
            : input;
    }
    async uploadPhoto(file) {
        if (!file?.buffer?.length)
            throw new common_1.BadRequestException('ছবি পাওয়া যায়নি');
        if (!this.storage)
            throw new common_1.BadRequestException('File storage is not configured');
        let out;
        try {
            out = await (0, sharp_1.default)(file.buffer, { failOn: 'error', limitInputPixels: 60_000_000 })
                .rotate()
                .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
                .flatten({ background: '#ffffff' })
                .jpeg({ quality: 88, mozjpeg: true })
                .toBuffer({ resolveWithObject: true });
        }
        catch {
            throw new common_1.BadRequestException('ছবিটি পড়া যাচ্ছে না। JPG বা PNG ছবি দিন।');
        }
        const key = `templates/photos/${crypto.randomUUID()}.jpg`;
        await this.storage.saveFile(key, out.data, 'image/jpeg');
        return { key, width: out.info.width, height: out.info.height };
    }
    async create(rawInput) {
        const input = this.cleanMarkup(rawInput);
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
    async update(id, rawInput) {
        const input = this.cleanMarkup(Object.fromEntries(Object.entries(rawInput).filter(([, value]) => value !== undefined)));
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
        const data = { ...merged };
        delete data.id;
        delete data.createdAt;
        delete data.updatedAt;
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
        const rest = { ...existing };
        delete rest.id;
        delete rest.createdAt;
        delete rest.updatedAt;
        return this.templates.create({
            data: {
                ...rest,
                slug,
                title: `${existing.title} (Copy)`.slice(0, 200),
                active: false,
                featured: false,
                version: 1,
                source: 'admin',
            },
        });
    }
    async uploadAsset(file, body = {}) {
        let asset;
        try {
            asset = (0, template_asset_util_1.validateTemplateAsset)(file);
        }
        catch (err) {
            throw new common_1.BadRequestException(err.message);
        }
        if (!this.storage) {
            throw new common_1.BadRequestException('File storage is not configured');
        }
        const jsonObj = asset.kind === 'json' && asset.json && typeof asset.json === 'object' &&
            !Array.isArray(asset.json)
            ? asset.json
            : {};
        const pick = (key) => body[key] !== undefined && body[key] !== '' ? body[key] : jsonObj[key];
        const title = String(pick('title') || '').trim();
        if (title.length < 3) {
            throw new common_1.BadRequestException('title is required (min 3 characters)');
        }
        let fields = pick('fields');
        if (typeof fields === 'string') {
            try {
                fields = JSON.parse(fields);
            }
            catch {
                throw new common_1.BadRequestException('fields must be a JSON array string');
            }
        }
        let storeBuffer = file.buffer;
        let templateBody;
        let style = typeof pick('style') === 'string' ? pick('style') : '';
        if (asset.kind === 'html') {
            const frag = (0, template_asset_util_1.extractHtmlFragment)((0, template_asset_util_1.sanitizeTemplateMarkup)(asset.text));
            templateBody = frag.body;
            if (!style)
                style = frag.style;
            storeBuffer = Buffer.from(templateBody, 'utf8');
        }
        else if (asset.kind === 'svg') {
            const svg = (0, template_asset_util_1.sanitizeTemplateMarkup)(asset.text);
            storeBuffer = Buffer.from(svg, 'utf8');
            templateBody = svg.length <= templates_util_1.TEMPLATE_BODY_MAX - 100
                ? `<div class="asset-template">${svg}</div>`
                : '<div class="asset-template" data-asset-kind="svg"></div>';
        }
        else if (asset.kind === 'json' &&
            typeof (jsonObj.body ?? jsonObj.html) === 'string') {
            const frag = (0, template_asset_util_1.extractHtmlFragment)((0, template_asset_util_1.sanitizeTemplateMarkup)(String(jsonObj.body ?? jsonObj.html)));
            templateBody = frag.body;
            if (!style)
                style = frag.style;
        }
        else {
            templateBody =
                `<div class="asset-template" data-asset-kind="${asset.kind}"></div>`;
        }
        if (templateBody.length > templates_util_1.TEMPLATE_BODY_MAX) {
            throw new common_1.BadRequestException(`Template body is too large (max ${templates_util_1.TEMPLATE_BODY_MAX} characters)`);
        }
        if (fields === undefined || fields === null) {
            fields = (0, templates_util_1.extractPlaceholders)(templateBody).map((key) => ({
                key,
                label: key.replace(/_/g, ' '),
                type: 'text',
                required: false,
                placeholder: '',
            }));
        }
        if (Array.isArray(fields) && fields.length) {
            const fieldErrors = (0, templates_util_1.validateFields)(fields, templateBody);
            if (fieldErrors.length) {
                throw new common_1.BadRequestException({ message: 'Invalid fields', errors: fieldErrors });
            }
        }
        else if (!Array.isArray(fields)) {
            throw new common_1.BadRequestException('fields must be an array');
        }
        const baseSlug = (0, templates_util_1.normalizeSlug)(String(pick('slug') || title)) || 'uploaded-template';
        let slug = baseSlug;
        for (let n = 2;; n++) {
            const clash = await this.templates.findUnique({
                where: { slug }, select: { id: true },
            });
            if (!clash)
                break;
            slug = `${baseSlug.slice(0, 150)}-${n}`;
        }
        const ext = asset.kind === 'jpg' ? 'jpg' : asset.kind;
        const assetPath = `templates/assets/${slug}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
        const input = {
            slug,
            category: String(pick('category') || 'design'),
            subcategory: (0, templates_util_1.normalizeSlug)(String(pick('subcategory') || 'uploaded')),
            language: pick('language') ? String(pick('language')) : 'bn',
            title: title.slice(0, 200),
            description: String(pick('description') || '').slice(0, 1000),
            fields,
            body: templateBody,
            style: style.slice(0, 20_000),
            paper: pick('paper') ? String(pick('paper')) : 'A4',
            orientation: pick('orientation') ? String(pick('orientation')) : 'portrait',
            active: body.active === true || body.active === 'true',
            featured: body.featured === true || body.featured === 'true',
            assetPath,
            assetKind: asset.kind,
            source: 'admin',
        };
        this.assertValid(input);
        await this.storage.saveFile(assetPath, storeBuffer, template_asset_util_1.ASSET_CONTENT_TYPES[asset.kind]);
        const created = await this.templates.create({
            data: this.withDefaults(input, 'admin'),
        });
        return this.withPreview(created);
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
                select: { slug: true, active: true },
            })
            : [];
        const existingSlugs = new Set(existing.map((r) => r.slug));
        const published = new Set(existing.filter((r) => r.active).map((r) => r.slug));
        let created = 0;
        let updated = 0;
        const CHUNK = 100;
        for (let i = 0; i < valid.length; i += CHUNK) {
            const chunk = valid.slice(i, i + CHUNK);
            await this.prisma.$transaction(chunk.map((input) => {
                const data = {
                    ...this.withDefaults(input, 'admin'),
                    active: published.has(input.slug) && input.active !== false,
                };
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
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService])
], TemplatesService);
//# sourceMappingURL=templates.service.js.map