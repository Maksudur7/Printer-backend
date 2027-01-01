import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import sharp from 'sharp';
import { StorageService } from '../../shared/storage/storage.service';
import { templatePriceKey } from '../design-studio/design-pricing';
import {
  ASSET_CONTENT_TYPES,
  AssetValidation,
  extractHtmlFragment,
  sanitizeTemplateMarkup,
  validateTemplateAsset,
} from './template-asset.util';
import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  TEMPLATE_BODY_MAX,
  TemplateInput,
  TemplateListQuery,
  buildTemplateWhere,
  duplicateSlug,
  extractPlaceholders,
  normalizeSlug,
  paginationMeta,
  parsePagination,
  toExportTemplate,
  validateFields,
  validateTemplateInput,
} from './templates.util';
import {
  kindPicks,
  kindWhere,
  PICKS_SHOWN,
  TEMPLATE_KINDS,
} from './template-kinds';

// The generated Prisma client in this environment predates the Template
// model (prisma generate needs network), so access the delegate through a
// narrow local type. After `prisma generate` this stays correct.
export interface TemplateRow {
  id: string;
  slug: string;
  title: string;
  version: number;
  [key: string]: unknown;
}
interface GroupRow {
  category?: string;
  subcategory?: string;
  language?: string;
  _count: { _all: number };
}
type DelegateArgs = Record<string, unknown>;
interface TemplateDelegate {
  findMany(args: DelegateArgs): Promise<TemplateRow[]>;
  findUnique(args: DelegateArgs): Promise<TemplateRow | null>;
  findFirst(args: DelegateArgs): Promise<TemplateRow | null>;
  count(args?: DelegateArgs): Promise<number>;
  groupBy(args: DelegateArgs): Promise<GroupRow[]>;
  create(args: DelegateArgs): Promise<TemplateRow>;
  update(args: DelegateArgs): Promise<TemplateRow>;
  delete(args: DelegateArgs): Promise<TemplateRow>;
  upsert(args: DelegateArgs): Promise<TemplateRow>;
}
interface PrismaWithTemplates {
  template: TemplateDelegate;
  $transaction(ops: Promise<TemplateRow>[]): Promise<TemplateRow[]>;
}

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

@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  /** Signed preview URL for an uploaded asset (7 days; refetch the
   *  list/detail to renew). Null for builtin HTML templates. */
  private withPreview<T extends Record<string, any>>(row: T): T {
    if (!row?.assetPath || !this.storage) return { ...row, previewUrl: null };
    try {
      return {
        ...row,
        previewUrl: this.storage.getSignedUrl(row.assetPath, 7 * 24 * 3600),
      };
    } catch {
      return { ...row, previewUrl: null };
    }
  }

  private get templates(): TemplateDelegate {
    return (this.prisma as unknown as PrismaWithTemplates).template;
  }

  /** List, paginated, with total + per-category counts (counts respect
   *  q/subcategory/language but ignore the category filter so the UI can
   *  show facet badges). Public callers see active only; the controller
   *  only passes includeInactive/active through for a verified admin
   *  JWT. Body/style are omitted; fetch slug/admin-id for the full row. */
  async list(query: TemplateListQuery & { page?: string; limit?: string }) {
    const { page, limit, skip } = parsePagination(query.page, query.limit);
    const where = buildTemplateWhere(query);
    const facetWhere = buildTemplateWhere(query, { ignoreCategory: true });
    const [data, total, grouped] = await Promise.all([
      this.templates.findMany({
        where,
        select: LIST_SELECT,
        // Featured (admin-pinned) templates first, then the usual order.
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
    const byCategory: Record<string, number> = {};
    for (const row of grouped)
      byCategory[row.category as string] = row._count._all;
    return {
      data: data.map((row: any) => this.withPreview(row)),
      ...paginationMeta(total, page, limit),
      counts: { total, byCategory },
    };
  }

  /** Category tree with counts (active only unless admin includeInactive). */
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
    const tree: Record<
      string,
      {
        total: number;
        subcategories: Record<
          string,
          { total: number; languages: Record<string, number> }
        >;
      }
    > = {};
    let total = 0;
    for (const row of grouped) {
      const count = row._count._all;
      total += count;
      const cat = (tree[row.category as string] ??= {
        total: 0,
        subcategories: {},
      });
      const sub = (cat.subcategories[row.subcategory as string] ??= {
        total: 0,
        languages: {},
      });
      cat.total += count;
      sub.total += count;
      sub.languages[row.language as string] =
        (sub.languages[row.language as string] ?? 0) + count;
    }
    return { total, categories: tree };
  }

  async getBySlug(slug: string) {
    const template = await this.templates.findFirst({
      where: { slug, active: true },
    });
    if (!template) throw new NotFoundException(`Template "${slug}" not found`);
    return {
      ...this.withPreview(template as any),
      // The GET /v1/pricing row an order for this template is charged at.
      priceKey: templatePriceKey(template as any),
    };
  }

  /** Admin-only full row by id, inactive drafts included (the public
   *  slug endpoint deliberately 404s inactive templates). */
  async getById(id: string) {
    const template = await this.templates.findUnique({ where: { id } });
    if (!template) throw new NotFoundException(`Template ${id} not found`);
    return this.withPreview(template as any);
  }

  /** The few designs shown first for what the customer needs: ones an admin
   *  starred, then our own picks, then anything else of that kind (so a
   *  library the admin replaced still fills the page). */
  async picks(kindId: string, language?: string) {
    const kind = Object.hasOwn(TEMPLATE_KINDS, kindId)
      ? TEMPLATE_KINDS[kindId]
      : undefined;
    if (!kind) throw new NotFoundException(`Template kind "${kindId}" not found`);
    const lang = language === 'en' ? 'en' : 'bn';
    const slugs = kindPicks(kind, lang);
    const where = { active: true, language: lang, ...kindWhere(kind) };
    const find = (extra: Record<string, unknown>) =>
      this.templates.findMany({
        where: { ...where, ...extra },
        select: LIST_SELECT,
        orderBy: [{ subcategory: 'asc' }, { title: 'asc' }],
        take: PICKS_SHOWN,
      });
    const [starred, ours] = await Promise.all([
      find({ featured: true }),
      find({ featured: false, slug: { in: slugs } }),
    ]);
    ours.sort((a: any, b: any) => slugs.indexOf(a.slug) - slugs.indexOf(b.slug));
    let rows = [...starred, ...ours].slice(0, PICKS_SHOWN);
    if (rows.length < PICKS_SHOWN) {
      const others = await find({
        slug: { notIn: rows.map((r: any) => r.slug) },
      });
      rows = [...rows, ...others].slice(0, PICKS_SHOWN);
    }
    return { data: rows.map((row: any) => this.withPreview(row)) };
  }

  /** Admin pin/unpin: featured templates list first everywhere. */
  async setFeatured(id: string, featured: unknown) {
    if (typeof featured !== 'boolean') {
      throw new BadRequestException('featured must be true or false');
    }
    const existing = await this.templates.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException(`Template ${id} not found`);
    const updated = await this.templates.update({
      where: { id },
      data: { featured },
    });
    return this.withPreview(updated as any);
  }

  private assertValid(input: TemplateInput, partial = false) {
    const errors = validateTemplateInput(input, { partial });
    if (errors.length) {
      throw new BadRequestException({ message: 'Invalid template', errors });
    }
  }

  private withDefaults(input: TemplateInput, source: string) {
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
      font:
        input.font ??
        (input.language === 'en' ? 'Times New Roman' : 'Hind Siliguri'),
      active: input.active ?? true,
      featured: input.featured ?? false,
      assetPath: input.assetPath ?? null,
      assetKind: input.assetKind ?? null,
      version: input.version ?? 1,
      source: input.source ?? source,
    };
  }

  /** Admin-authored markup is still sanitized (scripts, handlers, js: URLs). */
  private cleanMarkup(input: TemplateInput): TemplateInput {
    return typeof input.body === 'string'
      ? { ...input, body: sanitizeTemplateMarkup(input.body) }
      : input;
  }

  /**
   * Customer photo for an `image` field (design studio). Re-encoded with
   * sharp (strips EXIF/GPS, fixes rotation, caps size) so the stored
   * file is always a small, safe JPEG. Returns the storage key the
   * customer sends back as the field value.
   */
  async uploadPhoto(file: any): Promise<{ key: string; width: number; height: number }> {
    if (!file?.buffer?.length) throw new BadRequestException('ছবি পাওয়া যায়নি');
    if (!this.storage) throw new BadRequestException('File storage is not configured');
    let out: { data: Buffer; info: { width: number; height: number } };
    try {
      out = await sharp(file.buffer, { failOn: 'error', limitInputPixels: 60_000_000 })
        .rotate()
        .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 88, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
    } catch {
      throw new BadRequestException('ছবিটি পড়া যাচ্ছে না। JPG বা PNG ছবি দিন।');
    }
    const key = `templates/photos/${crypto.randomUUID()}.jpg`;
    await this.storage.saveFile(key, out.data, 'image/jpeg');
    return { key, width: out.info.width, height: out.info.height };
  }

  async create(rawInput: TemplateInput) {
    const input = this.cleanMarkup(rawInput);
    this.assertValid(input);
    const existing = await this.templates.findUnique({
      where: { slug: input.slug },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        `Template slug "${input.slug}" already exists`,
      );
    }
    return this.templates.create({ data: this.withDefaults(input, 'admin') });
  }

  async update(id: string, rawInput: TemplateInput) {
    // Request validation fills every field it was not sent with
    // `undefined`; merged as-is, a publish toggle would blank the record.
    const input = this.cleanMarkup(
      Object.fromEntries(
        Object.entries(rawInput).filter(([, value]) => value !== undefined),
      ) as TemplateInput,
    );
    const existing = await this.templates.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Template ${id} not found`);
    // Validate the merged record so body/fields placeholder consistency is
    // checked even when only one of them is being changed.
    const merged: TemplateInput = { ...existing, ...input };
    this.assertValid(merged);
    if (input.slug && input.slug !== existing.slug) {
      const clash = await this.templates.findUnique({
        where: { slug: input.slug },
        select: { id: true },
      });
      if (clash) {
        throw new ConflictException(
          `Template slug "${input.slug}" already exists`,
        );
      }
    }
    const data: Record<string, unknown> = { ...merged };
    delete data.id;
    delete data.createdAt;
    delete data.updatedAt;
    return this.templates.update({
      where: { id },
      data: { ...data, version: (existing.version ?? 1) + 1 },
    });
  }

  async remove(id: string) {
    const existing = await this.templates.findUnique({
      where: { id },
      select: { id: true, slug: true },
    });
    if (!existing) throw new NotFoundException(`Template ${id} not found`);
    await this.templates.delete({ where: { id } });
    return { deleted: true, id: existing.id, slug: existing.slug };
  }

  async duplicate(id: string) {
    const existing = await this.templates.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Template ${id} not found`);
    const siblings = await this.templates.findMany({
      where: { slug: { startsWith: `${existing.slug}-copy` } },
      select: { slug: true },
    });
    const slug = duplicateSlug(
      existing.slug,
      new Set(siblings.map((s) => s.slug)),
    );
    const rest: Record<string, unknown> = { ...existing };
    delete rest.id;
    delete rest.createdAt;
    delete rest.updatedAt;
    return this.templates.create({
      data: {
        ...rest,
        slug,
        title: `${existing.title} (Copy)`.slice(0, 200),
        // A fresh copy starts as an inactive admin draft so it never
        // appears in the public library before it is edited/reviewed.
        active: false,
        featured: false,
        version: 1,
        source: 'admin',
      },
    });
  }

  /**
   * Admin asset upload (Figma/Canva export): PNG/JPG/PDF/SVG/HTML/JSON.
   * Stores the file via StorageService and creates the template record
   * with category/paper/fields. HTML/SVG are sanitized and inlined as
   * the printable body; raster/PDF bodies reference the asset (the
   * order snapshot carries assetPath for the agent renderer).
   * Multipart fields: file, title, category, subcategory, language,
   * description, slug, paper, orientation, fields (JSON string),
   * style, active ('true'/'false', default false), featured.
   */
  async uploadAsset(file: any, body: Record<string, any> = {}) {
    let asset: AssetValidation;
    try {
      asset = validateTemplateAsset(file);
    } catch (err: any) {
      throw new BadRequestException(err.message);
    }
    if (!this.storage) {
      throw new BadRequestException('File storage is not configured');
    }
    const jsonObj =
      asset.kind === 'json' && asset.json && typeof asset.json === 'object' &&
      !Array.isArray(asset.json)
        ? (asset.json as Record<string, any>)
        : {};
    const pick = (key: string) =>
      body[key] !== undefined && body[key] !== '' ? body[key] : jsonObj[key];

    const title = String(pick('title') || '').trim();
    if (title.length < 3) {
      throw new BadRequestException('title is required (min 3 characters)');
    }
    let fields: unknown = pick('fields');
    if (typeof fields === 'string') {
      try { fields = JSON.parse(fields); }
      catch { throw new BadRequestException('fields must be a JSON array string'); }
    }

    // Build the printable body + the exact bytes to store.
    let storeBuffer: Buffer = file.buffer;
    let templateBody: string;
    let style = typeof pick('style') === 'string' ? pick('style') : '';
    if (asset.kind === 'html') {
      const frag = extractHtmlFragment(sanitizeTemplateMarkup(asset.text!));
      templateBody = frag.body;
      if (!style) style = frag.style;
      storeBuffer = Buffer.from(templateBody, 'utf8');
    } else if (asset.kind === 'svg') {
      const svg = sanitizeTemplateMarkup(asset.text!);
      storeBuffer = Buffer.from(svg, 'utf8');
      templateBody = svg.length <= TEMPLATE_BODY_MAX - 100
        ? `<div class="asset-template">${svg}</div>`
        : '<div class="asset-template" data-asset-kind="svg"></div>';
    } else if (asset.kind === 'json' &&
               typeof (jsonObj.body ?? jsonObj.html) === 'string') {
      const frag = extractHtmlFragment(
        sanitizeTemplateMarkup(String(jsonObj.body ?? jsonObj.html)));
      templateBody = frag.body;
      if (!style) style = frag.style;
    } else {
      templateBody =
        `<div class="asset-template" data-asset-kind="${asset.kind}"></div>`;
    }
    if (templateBody.length > TEMPLATE_BODY_MAX) {
      throw new BadRequestException(`Template body is too large (max ${TEMPLATE_BODY_MAX} characters)`);
    }

    // Fields: supplied schema wins; otherwise auto-create one text
    // field per {{placeholder}}; fixed assets may have none.
    if (fields === undefined || fields === null) {
      fields = extractPlaceholders(templateBody).map((key) => ({
        key,
        label: key.replace(/_/g, ' '),
        type: 'text',
        required: false,
        placeholder: '',
      }));
    }
    if (Array.isArray(fields) && fields.length) {
      const fieldErrors = validateFields(fields, templateBody);
      if (fieldErrors.length) {
        throw new BadRequestException({ message: 'Invalid fields', errors: fieldErrors });
      }
    } else if (!Array.isArray(fields)) {
      throw new BadRequestException('fields must be an array');
    }

    const baseSlug =
      normalizeSlug(String(pick('slug') || title)) || 'uploaded-template';
    let slug = baseSlug;
    for (let n = 2; ; n++) {
      const clash = await this.templates.findUnique({
        where: { slug }, select: { id: true },
      });
      if (!clash) break;
      slug = `${baseSlug.slice(0, 150)}-${n}`;
    }
    const ext = asset.kind === 'jpg' ? 'jpg' : asset.kind;
    const assetPath =
      `templates/assets/${slug}-${crypto.randomBytes(6).toString('hex')}.${ext}`;

    const input: TemplateInput = {
      slug,
      category: String(pick('category') || 'design'),
      subcategory: normalizeSlug(String(pick('subcategory') || 'uploaded')),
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
    await this.storage.saveFile(
      assetPath, storeBuffer, ASSET_CONTENT_TYPES[asset.kind]);
    const created = await this.templates.create({
      data: this.withDefaults(input, 'admin'),
    });
    return this.withPreview(created as any);
  }

  async exportAll() {
    const rows = await this.templates.findMany({
      orderBy: [{ category: 'asc' }, { slug: 'asc' }],
    });
    return {
      exportedAt: new Date().toISOString(),
      count: rows.length,
      templates: rows.map((row) => toExportTemplate(row)),
    };
  }

  /** Bulk upsert by slug. Invalid rows are reported, not fatal; valid rows
   *  are written in chunked transactions. An import never publishes: new
   *  templates arrive as drafts and existing drafts stay drafts. */
  async importMany(items: Record<string, unknown>[]) {
    if (!Array.isArray(items)) {
      throw new BadRequestException('templates must be an array');
    }
    const errors: { slug: string | null; errors: string[] }[] = [];
    const valid: TemplateInput[] = [];
    const seen = new Set<string>();
    for (const item of items) {
      const input = item as TemplateInput;
      const rowErrors = validateTemplateInput(input);
      if (input.slug && seen.has(input.slug)) {
        rowErrors.push(`duplicate slug "${input.slug}" in import payload`);
      }
      if (rowErrors.length) {
        errors.push({ slug: input.slug ?? null, errors: rowErrors });
      } else {
        seen.add(input.slug as string);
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
    const published = new Set(
      existing.filter((r) => r.active).map((r) => r.slug),
    );

    let created = 0;
    let updated = 0;
    const CHUNK = 100;
    for (let i = 0; i < valid.length; i += CHUNK) {
      const chunk = valid.slice(i, i + CHUNK);
      await (this.prisma as unknown as PrismaWithTemplates).$transaction(
        chunk.map((input) => {
          const data = {
            ...this.withDefaults(input, 'admin'),
            // The file may hide a published template, never show a hidden one.
            active: published.has(input.slug as string) && input.active !== false,
          };
          return this.templates.upsert({
            where: { slug: input.slug },
            create: data,
            update: data,
          });
        }),
      );
      for (const input of chunk) {
        if (existingSlugs.has(input.slug as string)) updated++;
        else created++;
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
}
