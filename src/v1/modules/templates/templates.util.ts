import { kindWhere, TEMPLATE_KINDS } from './template-kinds';
// Pure template-library logic: validation, placeholder extraction, search
// filter construction and pagination. No Nest/Prisma imports so it is unit
// testable without a database (see templates.util.spec.ts).

/** BD mobile normalize (+880/spaces/Bengali digits -> 01XXXXXXXXX) or
 *  null. Local copy of common/utils/phone.util logic to keep this
 *  module import-pure; keep the two in sync. */
function tryNormalizeBdPhoneNumber(raw: string): string | null {
  const bn = '০১২৩৪৫৬৭৮৯';
  let digits = raw.replace(/[০-৯]/g, (d) => String(bn.indexOf(d))).replace(/\D/g, '');
  if (digits.startsWith('00880')) digits = digits.slice(4);
  else if (digits.startsWith('88')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('1')) digits = '0' + digits;
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}

export const TEMPLATE_CATEGORIES = [
  'cv',
  'application',
  'letter',
  'legal',
  'official',
  'design',
] as const;
export const TEMPLATE_LANGUAGES = ['bn', 'en'] as const;
export const TEMPLATE_PAPERS = [
  'A4',
  'Legal',
  'A5',
  'Letter',
  'Card',
  'Banner',
  'Poster',
] as const;
export const TEMPLATE_ORIENTATIONS = ['portrait', 'landscape'] as const;
export const TEMPLATE_SOURCES = ['builtin', 'admin'] as const;
/** Imported Figma/Canva SVGs carry their (downscaled) images inline. */
export const TEMPLATE_BODY_MAX = 1_500_000;

export const TEMPLATE_FIELD_TYPES = [
  'text',
  'textarea',
  'date',
  'number',
  'tel',
  'email',
  'select',
  'checkbox',
  // Design-studio (Canva-style) fields:
  //  image — customer photo slot; value is a storage key from
  //          POST /v1/templates/photo, inlined into the order snapshot.
  //  style — element position/size/colour/font set by the canvas
  //          editor, substituted into SVG attributes (x="{{k__x}}").
  'image',
  'style',
] as const;

/** Storage keys produced by TemplatesService.uploadPhoto. */
export const TEMPLATE_PHOTO_KEY_RE = /^templates\/photos\/[a-f0-9-]{36}\.jpg$/;
/** Safe attribute values for style fields: numbers, #hex, font names. */
export const TEMPLATE_STYLE_VALUE_RE = /^[#\w\s.,%()'-]{0,80}$/u;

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

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FIELD_KEY_RE = /^[a-z][a-z0-9_]*$/;
const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g;

export function normalizeSlug(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160);
}

export function extractPlaceholders(body: string): string[] {
  const found = new Set<string>();
  for (const match of String(body ?? '').matchAll(PLACEHOLDER_RE)) {
    found.add(match[1]);
  }
  return [...found];
}

/** Validate a field schema; when body is given, every {{placeholder}} in the
 *  body must have a matching field (otherwise the printed page would show a
 *  raw {{key}}). Returns human-readable errors, empty when valid. */
export function validateFields(fields: unknown, body?: string): string[] {
  const errors: string[] = [];
  if (!Array.isArray(fields)) return ['fields must be an array'];
  if (fields.length === 0)
    errors.push('fields must contain at least one field');
  if (fields.length > 80) errors.push('fields must contain at most 80 fields');

  const keys = new Set<string>();
  fields.forEach((raw, i) => {
    const at = `fields[${i}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`${at} must be an object`);
      return;
    }
    const f = raw as Record<string, unknown>;
    if (typeof f.key !== 'string' || !FIELD_KEY_RE.test(f.key)) {
      errors.push(
        `${at}.key must match ${FIELD_KEY_RE} (lowercase snake_case)`,
      );
    } else if (keys.has(f.key)) {
      errors.push(`${at}.key "${f.key}" is duplicated`);
    } else {
      keys.add(f.key);
    }
    if (typeof f.label !== 'string' || !f.label.trim()) {
      errors.push(`${at}.label is required`);
    }
    if (
      typeof f.type !== 'string' ||
      !(TEMPLATE_FIELD_TYPES as readonly string[]).includes(f.type)
    ) {
      errors.push(
        `${at}.type must be one of ${TEMPLATE_FIELD_TYPES.join(', ')}`,
      );
    }
    if (f.required !== undefined && typeof f.required !== 'boolean') {
      errors.push(`${at}.required must be a boolean`);
    }
    if (f.placeholder !== undefined && typeof f.placeholder !== 'string') {
      errors.push(`${at}.placeholder must be a string`);
    }
    if (f.type === 'select') {
      if (
        !Array.isArray(f.options) ||
        f.options.length === 0 ||
        f.options.some((o) => typeof o !== 'string' || !o.trim())
      ) {
        errors.push(
          `${at}.options must be a non-empty string array for select fields`,
        );
      }
    } else if (f.options !== undefined && !Array.isArray(f.options)) {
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

export function validateMargins(margins: unknown): string[] {
  if (margins === undefined || margins === null) return [];
  if (typeof margins !== 'object' || Array.isArray(margins)) {
    return ['margins must be an object {top,right,bottom,left} in mm'];
  }
  const errors: string[] = [];
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const v = (margins as Record<string, unknown>)[side];
    if (
      v !== undefined &&
      (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 60)
    ) {
      errors.push(`margins.${side} must be a number between 0 and 60 (mm)`);
    }
  }
  return errors;
}

/** Full (create/import) or partial (update) template validation. */
export function validateTemplateInput(
  input: TemplateInput,
  opts: { partial?: boolean } = {},
): string[] {
  const errors: string[] = [];
  const required = (name: keyof TemplateInput) => {
    if (!opts.partial && (input[name] === undefined || input[name] === '')) {
      errors.push(`${name} is required`);
      return true;
    }
    return input[name] === undefined;
  };

  if (
    !required('slug') &&
    (typeof input.slug !== 'string' ||
      !SLUG_RE.test(input.slug) ||
      input.slug.length > 160)
  ) {
    errors.push('slug must be lowercase kebab-case, max 160 chars');
  }
  if (
    !required('category') &&
    !(TEMPLATE_CATEGORIES as readonly string[]).includes(String(input.category))
  ) {
    errors.push(`category must be one of ${TEMPLATE_CATEGORIES.join(', ')}`);
  }
  if (
    !required('subcategory') &&
    (typeof input.subcategory !== 'string' || !SLUG_RE.test(input.subcategory))
  ) {
    errors.push('subcategory must be lowercase kebab-case');
  }
  if (
    input.language !== undefined &&
    !(TEMPLATE_LANGUAGES as readonly string[]).includes(input.language)
  ) {
    errors.push('language must be "bn" or "en"');
  }
  if (
    !required('title') &&
    (typeof input.title !== 'string' ||
      input.title.trim().length < 3 ||
      input.title.length > 200)
  ) {
    errors.push('title must be 3-200 characters');
  }
  if (
    input.description !== undefined &&
    (typeof input.description !== 'string' || input.description.length > 1000)
  ) {
    errors.push('description must be a string of at most 1000 characters');
  }
  if (
    !required('body') &&
    (typeof input.body !== 'string' ||
      input.body.trim().length < 20 ||
      input.body.length > TEMPLATE_BODY_MAX)
  ) {
    errors.push(`body must be HTML of 20-${TEMPLATE_BODY_MAX} characters`);
  }
  if (
    input.style !== undefined &&
    (typeof input.style !== 'string' || input.style.length > 20_000)
  ) {
    errors.push('style must be a CSS string of at most 20000 characters');
  }
  if (
    input.paper !== undefined &&
    !(TEMPLATE_PAPERS as readonly string[]).includes(input.paper)
  ) {
    errors.push(`paper must be one of ${TEMPLATE_PAPERS.join(', ')}`);
  }
  if (
    input.orientation !== undefined &&
    !(TEMPLATE_ORIENTATIONS as readonly string[]).includes(input.orientation)
  ) {
    errors.push('orientation must be "portrait" or "landscape"');
  }
  if (
    input.font !== undefined &&
    (typeof input.font !== 'string' ||
      !input.font.trim() ||
      input.font.length > 80)
  ) {
    errors.push('font must be a non-empty string, max 80 characters');
  }
  if (input.active !== undefined && typeof input.active !== 'boolean') {
    errors.push('active must be a boolean');
  }
  if (input.featured !== undefined && typeof input.featured !== 'boolean') {
    errors.push('featured must be a boolean');
  }
  if (
    input.assetKind !== undefined && input.assetKind !== null &&
    !['png', 'jpg', 'pdf', 'svg', 'html', 'json'].includes(input.assetKind)
  ) {
    errors.push('assetKind must be png, jpg, pdf, svg, html or json');
  }
  if (
    input.version !== undefined &&
    (!Number.isInteger(input.version) || input.version < 1)
  ) {
    errors.push('version must be an integer >= 1');
  }
  if (
    input.source !== undefined &&
    !(TEMPLATE_SOURCES as readonly string[]).includes(input.source)
  ) {
    errors.push('source must be "builtin" or "admin"');
  }
  if (!opts.partial || input.fields !== undefined) {
    // Placeholder cross-check only when both sides are present; on partial
    // update the service re-validates the merged record. Fixed uploaded
    // assets (assetPath set) may legitimately have zero editable fields.
    const emptyAssetFields =
      Array.isArray(input.fields) && input.fields.length === 0 &&
      Boolean(input.assetPath);
    if (!emptyAssetFields) {
      errors.push(
        ...validateFields(
          input.fields,
          typeof input.body === 'string' ? input.body : undefined,
        ),
      );
    }
  }
  errors.push(...validateMargins(input.margins));
  return errors;
}

export function parsePagination(
  pageRaw?: string | number,
  limitRaw?: string | number,
): { page: number; limit: number; skip: number } {
  const pageNum = Math.floor(Number(pageRaw));
  const limitNum = Math.floor(Number(limitRaw));
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : 1;
  const limit =
    Number.isFinite(limitNum) && limitNum >= 1 ? Math.min(limitNum, 100) : 24;
  return { page, limit, skip: (page - 1) * limit };
}

export function paginationMeta(total: number, page: number, limit: number) {
  return {
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    hasNext: page * limit < total,
    hasPrev: page > 1,
  };
}

export interface TemplateListQuery {
  /** A customer's need (template-kinds.ts), e.g. "leave". */
  kind?: string;
  category?: string;
  subcategory?: string;
  language?: string;
  q?: string;
  /** Admin-only filters (controller enforces admin JWT when set):
   *  includeInactive drops the active=true restriction; active
   *  (true/false) then narrows to exactly that state. */
  includeInactive?: boolean;
  active?: boolean;
}

/** Parse a query-string boolean; undefined when absent/unrecognised. */
export function parseBooleanQuery(
  raw?: string | boolean,
): boolean | undefined {
  if (typeof raw === 'boolean') return raw;
  const v = String(raw ?? '').trim().toLowerCase();
  if (['true', '1', 'yes'].includes(v)) return true;
  if (['false', '0', 'no'].includes(v)) return false;
  return undefined;
}

/** Prisma `where` for the public list. Unknown category/language values are
 *  kept as filters (they simply match nothing) except q, which becomes a
 *  case-insensitive OR over the searchable text columns. */
export function buildTemplateWhere(
  query: TemplateListQuery,
  opts: { publicOnly?: boolean; ignoreCategory?: boolean } = {},
): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (query.active !== undefined) where.active = query.active;
  else if (opts.publicOnly !== false && !query.includeInactive)
    where.active = true;
  const category = query.category?.trim().toLowerCase();
  if (category && !opts.ignoreCategory) {
    // "cv,letter,legal" = any of these (admin Documents library).
    const list = category.split(',').map((c) => c.trim()).filter(Boolean);
    where.category = list.length > 1 ? { in: list } : list[0];
  }
  const subcategory = query.subcategory?.trim().toLowerCase();
  if (subcategory) {
    const subs = subcategory.split(',').map((c) => c.trim()).filter(Boolean);
    where.subcategory = subs.length > 1 ? { in: subs } : subs[0];
  }
  const kind =
    query.kind && Object.hasOwn(TEMPLATE_KINDS, query.kind)
      ? TEMPLATE_KINDS[query.kind]
      : undefined;
  if (kind) Object.assign(where, kindWhere(kind));
  const language = query.language?.trim().toLowerCase();
  if (language) where.language = language;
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

/** First free slug for a duplicate: base-copy, base-copy-2, ... */
export function duplicateSlug(
  base: string,
  taken: ReadonlySet<string>,
): string {
  const stem = `${normalizeSlug(base).slice(0, 140)}-copy`;
  if (!taken.has(stem)) return stem;
  for (let n = 2; ; n++) {
    const candidate = `${stem}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Strip identity/timestamps for export so the file re-imports anywhere. */
export function toExportTemplate<T extends Record<string, unknown>>(row: T) {
  const { id, createdAt, updatedAt, ...rest } = row as Record<string, unknown>;
  void id;
  void createdAt;
  void updatedAt;
  return rest;
}

/**
 * Validate + sanitise customer field values against a template's field
 * schema (template-studio order). Only known keys survive, every value
 * is coerced to a trimmed string (checkbox booleans -> 'হ্যাঁ'/''), size
 * is capped, required/select/email/tel/number/date shapes are checked.
 * Returns the clean values plus human-readable errors.
 */
export function validateTemplateValues(
  fields: unknown,
  values: unknown,
): { values: Record<string, string>; errors: string[] } {
  const errors: string[] = [];
  const clean: Record<string, string> = {};
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    return { values: clean, errors: ['values must be an object'] };
  }
  if (JSON.stringify(values).length > 65536) {
    return { values: clean, errors: ['values is too large (max 64KB)'] };
  }
  const schema = (Array.isArray(fields) ? fields : []) as TemplateField[];
  const raw = values as Record<string, unknown>;
  for (const field of schema) {
    const v = raw[field.key];
    let text = '';
    if (typeof v === 'boolean') text = v ? 'হ্যাঁ' : '';
    else if (typeof v === 'number' && Number.isFinite(v)) text = String(v);
    else if (typeof v === 'string') text = v.trim();
    else if (v !== undefined && v !== null) {
      errors.push(`${field.key} must be a string`);
      continue;
    }
    if (text.length > 5000) {
      errors.push(`${field.key} is too long (max 5000 characters)`);
      continue;
    }
    if (field.required && !text) {
      errors.push(`${field.key} (${field.label}) is required`);
    } else if (text && field.type === 'select' &&
        Array.isArray(field.options) && field.options.length &&
        !field.options.includes(text)) {
      errors.push(`${field.key} must be one of the template options`);
    } else if (text && field.type === 'email' &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      errors.push(`${field.key} must be a valid email`);
    } else if (text && field.type === 'tel') {
      // +880 / spaces / Bengali digits accepted; stored canonical.
      const normalized = tryNormalizeBdPhoneNumber(text);
      if (!normalized) {
        errors.push(`${field.key} must be an 11-digit BD mobile number`);
      } else {
        text = normalized;
      }
    } else if (text && field.type === 'image' && !TEMPLATE_PHOTO_KEY_RE.test(text)) {
      errors.push(`${field.key} must be an uploaded photo`);
    } else if (text && field.type === 'style' && !TEMPLATE_STYLE_VALUE_RE.test(text)) {
      errors.push(`${field.key} has an invalid style value`);
    } else if (text && field.type === 'number' &&
        !Number.isFinite(Number(text))) {
      errors.push(`${field.key} must be a number`);
    } else if (text && field.type === 'date' &&
        Number.isNaN(Date.parse(text))) {
      errors.push(`${field.key} must be a valid date`);
    }
    clean[field.key] = text;
  }
  return { values: clean, errors };
}
