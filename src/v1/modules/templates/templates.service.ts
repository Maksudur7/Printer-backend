import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  TemplateInput,
  TemplateListQuery,
  buildTemplateWhere,
  duplicateSlug,
  paginationMeta,
  parsePagination,
  toExportTemplate,
  validateTemplateInput,
} from './templates.util';

// The generated Prisma client in this environment predates the Template
// model (prisma generate needs network), so access the delegate through a
// narrow local type. After `prisma generate` this stays correct.
interface TemplateRow {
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
  version: true,
  source: true,
  createdAt: true,
  updatedAt: true,
};

@Injectable()
export class TemplatesService {
  constructor(private readonly prisma: PrismaService) {}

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
        orderBy: [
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
      data,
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
    return template;
  }

  /** Admin-only full row by id, inactive drafts included (the public
   *  slug endpoint deliberately 404s inactive templates). */
  async getById(id: string) {
    const template = await this.templates.findUnique({ where: { id } });
    if (!template) throw new NotFoundException(`Template ${id} not found`);
    return template;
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
      version: input.version ?? 1,
      source: input.source ?? source,
    };
  }

  async create(input: TemplateInput) {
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

  async update(id: string, input: TemplateInput) {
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
      templates: rows.map((row) => toExportTemplate(row)),
    };
  }

  /** Bulk upsert by slug. Invalid rows are reported, not fatal; valid rows
   *  are written in chunked transactions. */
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
          select: { slug: true },
        })
      : [];
    const existingSlugs = new Set(existing.map((r) => r.slug));

    let created = 0;
    let updated = 0;
    const CHUNK = 100;
    for (let i = 0; i < valid.length; i += CHUNK) {
      const chunk = valid.slice(i, i + CHUNK);
      await (this.prisma as unknown as PrismaWithTemplates).$transaction(
        chunk.map((input) => {
          const data = this.withDefaults(input, 'admin');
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
