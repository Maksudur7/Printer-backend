"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TEMPLATE_FIELD_TYPES = exports.TEMPLATE_SOURCES = exports.TEMPLATE_ORIENTATIONS = exports.TEMPLATE_PAPERS = exports.TEMPLATE_LANGUAGES = exports.TEMPLATE_CATEGORIES = void 0;
exports.normalizeSlug = normalizeSlug;
exports.extractPlaceholders = extractPlaceholders;
exports.validateFields = validateFields;
exports.validateMargins = validateMargins;
exports.validateTemplateInput = validateTemplateInput;
exports.parsePagination = parsePagination;
exports.paginationMeta = paginationMeta;
exports.buildTemplateWhere = buildTemplateWhere;
exports.duplicateSlug = duplicateSlug;
exports.toExportTemplate = toExportTemplate;
exports.TEMPLATE_CATEGORIES = [
    'cv',
    'application',
    'letter',
    'legal',
    'official',
    'design',
];
exports.TEMPLATE_LANGUAGES = ['bn', 'en'];
exports.TEMPLATE_PAPERS = ['A4', 'Legal', 'A5', 'Letter', 'Card', 'Banner', 'Poster'];
exports.TEMPLATE_ORIENTATIONS = ['portrait', 'landscape'];
exports.TEMPLATE_SOURCES = ['builtin', 'admin'];
exports.TEMPLATE_FIELD_TYPES = [
    'text',
    'textarea',
    'date',
    'number',
    'tel',
    'email',
    'select',
    'checkbox',
];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FIELD_KEY_RE = /^[a-z][a-z0-9_]*$/;
const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g;
function normalizeSlug(raw) {
    return String(raw ?? '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 160);
}
function extractPlaceholders(body) {
    const found = new Set();
    for (const match of String(body ?? '').matchAll(PLACEHOLDER_RE)) {
        found.add(match[1]);
    }
    return [...found];
}
function validateFields(fields, body) {
    const errors = [];
    if (!Array.isArray(fields))
        return ['fields must be an array'];
    if (fields.length === 0)
        errors.push('fields must contain at least one field');
    if (fields.length > 80)
        errors.push('fields must contain at most 80 fields');
    const keys = new Set();
    fields.forEach((raw, i) => {
        const at = `fields[${i}]`;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            errors.push(`${at} must be an object`);
            return;
        }
        const f = raw;
        if (typeof f.key !== 'string' || !FIELD_KEY_RE.test(f.key)) {
            errors.push(`${at}.key must match ${FIELD_KEY_RE} (lowercase snake_case)`);
        }
        else if (keys.has(f.key)) {
            errors.push(`${at}.key "${f.key}" is duplicated`);
        }
        else {
            keys.add(f.key);
        }
        if (typeof f.label !== 'string' || !f.label.trim()) {
            errors.push(`${at}.label is required`);
        }
        if (typeof f.type !== 'string' ||
            !exports.TEMPLATE_FIELD_TYPES.includes(f.type)) {
            errors.push(`${at}.type must be one of ${exports.TEMPLATE_FIELD_TYPES.join(', ')}`);
        }
        if (f.required !== undefined && typeof f.required !== 'boolean') {
            errors.push(`${at}.required must be a boolean`);
        }
        if (f.placeholder !== undefined && typeof f.placeholder !== 'string') {
            errors.push(`${at}.placeholder must be a string`);
        }
        if (f.type === 'select') {
            if (!Array.isArray(f.options) ||
                f.options.length === 0 ||
                f.options.some((o) => typeof o !== 'string' || !o.trim())) {
                errors.push(`${at}.options must be a non-empty string array for select fields`);
            }
        }
        else if (f.options !== undefined && !Array.isArray(f.options)) {
            errors.push(`${at}.options must be an array`);
        }
    });
    if (typeof body === 'string') {
        for (const key of extractPlaceholders(body)) {
            if (!keys.has(key)) {
                errors.push(`body placeholder {{${key}}} has no matching field`);
            }
        }
    }
    return errors;
}
function validateMargins(margins) {
    if (margins === undefined || margins === null)
        return [];
    if (typeof margins !== 'object' || Array.isArray(margins)) {
        return ['margins must be an object {top,right,bottom,left} in mm'];
    }
    const errors = [];
    for (const side of ['top', 'right', 'bottom', 'left']) {
        const v = margins[side];
        if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 60)) {
            errors.push(`margins.${side} must be a number between 0 and 60 (mm)`);
        }
    }
    return errors;
}
function validateTemplateInput(input, opts = {}) {
    const errors = [];
    const required = (name) => {
        if (!opts.partial && (input[name] === undefined || input[name] === '')) {
            errors.push(`${name} is required`);
            return true;
        }
        return input[name] === undefined;
    };
    if (!required('slug') && (typeof input.slug !== 'string' || !SLUG_RE.test(input.slug) || input.slug.length > 160)) {
        errors.push('slug must be lowercase kebab-case, max 160 chars');
    }
    if (!required('category') && !exports.TEMPLATE_CATEGORIES.includes(String(input.category))) {
        errors.push(`category must be one of ${exports.TEMPLATE_CATEGORIES.join(', ')}`);
    }
    if (!required('subcategory') && (typeof input.subcategory !== 'string' || !SLUG_RE.test(input.subcategory))) {
        errors.push('subcategory must be lowercase kebab-case');
    }
    if (input.language !== undefined && !exports.TEMPLATE_LANGUAGES.includes(input.language)) {
        errors.push('language must be "bn" or "en"');
    }
    if (!required('title') && (typeof input.title !== 'string' || input.title.trim().length < 3 || input.title.length > 200)) {
        errors.push('title must be 3-200 characters');
    }
    if (input.description !== undefined && (typeof input.description !== 'string' || input.description.length > 1000)) {
        errors.push('description must be a string of at most 1000 characters');
    }
    if (!required('body') && (typeof input.body !== 'string' || input.body.trim().length < 20 || input.body.length > 200_000)) {
        errors.push('body must be HTML of 20-200000 characters');
    }
    if (input.style !== undefined && (typeof input.style !== 'string' || input.style.length > 20_000)) {
        errors.push('style must be a CSS string of at most 20000 characters');
    }
    if (input.paper !== undefined && !exports.TEMPLATE_PAPERS.includes(input.paper)) {
        errors.push(`paper must be one of ${exports.TEMPLATE_PAPERS.join(', ')}`);
    }
    if (input.orientation !== undefined && !exports.TEMPLATE_ORIENTATIONS.includes(input.orientation)) {
        errors.push('orientation must be "portrait" or "landscape"');
    }
    if (input.font !== undefined && (typeof input.font !== 'string' || !input.font.trim() || input.font.length > 80)) {
        errors.push('font must be a non-empty string, max 80 characters');
    }
    if (input.active !== undefined && typeof input.active !== 'boolean') {
        errors.push('active must be a boolean');
    }
    if (input.version !== undefined && (!Number.isInteger(input.version) || input.version < 1)) {
        errors.push('version must be an integer >= 1');
    }
    if (input.source !== undefined && !exports.TEMPLATE_SOURCES.includes(input.source)) {
        errors.push('source must be "builtin" or "admin"');
    }
    if (!opts.partial || input.fields !== undefined) {
        errors.push(...validateFields(input.fields, typeof input.body === 'string' ? input.body : undefined));
    }
    errors.push(...validateMargins(input.margins));
    return errors;
}
function parsePagination(pageRaw, limitRaw) {
    const pageNum = Math.floor(Number(pageRaw));
    const limitNum = Math.floor(Number(limitRaw));
    const page = Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : 1;
    const limit = Number.isFinite(limitNum) && limitNum >= 1 ? Math.min(limitNum, 100) : 24;
    return { page, limit, skip: (page - 1) * limit };
}
function paginationMeta(total, page, limit) {
    return {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasNext: page * limit < total,
        hasPrev: page > 1,
    };
}
function buildTemplateWhere(query, opts = {}) {
    const where = {};
    if (opts.publicOnly !== false)
        where.active = true;
    const category = query.category?.trim().toLowerCase();
    if (category && !opts.ignoreCategory)
        where.category = category;
    const subcategory = query.subcategory?.trim().toLowerCase();
    if (subcategory)
        where.subcategory = subcategory;
    const language = query.language?.trim().toLowerCase();
    if (language)
        where.language = language;
    const q = query.q?.trim();
    if (q) {
        const contains = { contains: q, mode: 'insensitive' };
        where.OR = [
            { title: contains },
            { description: contains },
            { slug: contains },
            { subcategory: contains },
        ];
    }
    return where;
}
function duplicateSlug(base, taken) {
    const stem = `${normalizeSlug(base).slice(0, 140)}-copy`;
    if (!taken.has(stem))
        return stem;
    for (let n = 2;; n++) {
        const candidate = `${stem}-${n}`;
        if (!taken.has(candidate))
            return candidate;
    }
}
function toExportTemplate(row) {
    const { id, createdAt, updatedAt, ...rest } = row;
    void id;
    void createdAt;
    void updatedAt;
    return rest;
}
//# sourceMappingURL=templates.util.js.map