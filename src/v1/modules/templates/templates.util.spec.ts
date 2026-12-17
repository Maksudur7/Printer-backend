import {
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

const validTemplate = {
  slug: 'application-leave-bn-classic-standard',
  category: 'application',
  subcategory: 'leave',
  language: 'bn',
  title: 'ছুটির আবেদন — ক্লাসিক',
  description: 'Leave application',
  fields: [
    {
      key: 'full_name',
      label: 'নাম',
      type: 'text',
      required: true,
      placeholder: 'নাম লিখুন',
    },
    {
      key: 'reason',
      label: 'কারণ',
      type: 'textarea',
      required: true,
      placeholder: '',
    },
  ],
  body: '<div><p>{{full_name}}</p><p>{{reason}}</p></div>',
  style: '@page{size:A4}',
  paper: 'A4',
  orientation: 'portrait',
  margins: { top: 20, right: 20, bottom: 20, left: 25 },
  font: 'Hind Siliguri',
  active: true,
  version: 1,
  source: 'builtin',
};

describe('templates.util validation', () => {
  it('accepts a valid template', () => {
    expect(validateTemplateInput(validTemplate)).toEqual([]);
  });

  it('rejects bad slug/category/language/paper', () => {
    const errors = validateTemplateInput({
      ...validTemplate,
      slug: 'Bad Slug!',
      category: 'unknown',
      language: 'fr',
      paper: 'Tabloid',
    });
    expect(errors.join(' ')).toMatch(/slug/);
    expect(errors.join(' ')).toMatch(/category/);
    expect(errors.join(' ')).toMatch(/language/);
    expect(errors.join(' ')).toMatch(/paper/);
  });

  it('rejects duplicate field keys and unknown field types', () => {
    const errors = validateFields([
      {
        key: 'name',
        label: 'Name',
        type: 'text',
        required: true,
        placeholder: '',
      },
      {
        key: 'name',
        label: 'Name 2',
        type: 'magic',
        required: true,
        placeholder: '',
      },
    ]);
    expect(errors.join(' ')).toMatch(/duplicated/);
    expect(errors.join(' ')).toMatch(/type must be one of/);
  });

  it('rejects body placeholders without a matching field', () => {
    const errors = validateTemplateInput({
      ...validTemplate,
      body: '<p>{{full_name}} {{missing_key}}</p>',
    });
    expect(errors.join(' ')).toMatch(/missing_key/);
  });

  it('requires options for select fields', () => {
    const errors = validateFields([
      {
        key: 'choice',
        label: 'Choice',
        type: 'select',
        required: false,
        placeholder: '',
      },
    ]);
    expect(errors.join(' ')).toMatch(/options/);
    expect(
      validateFields([
        {
          key: 'choice',
          label: 'Choice',
          type: 'select',
          required: false,
          placeholder: '',
          options: ['A', 'B'],
        },
      ]),
    ).toEqual([]);
  });

  it('validates margins range', () => {
    expect(
      validateTemplateInput({ ...validTemplate, margins: { top: 99 } }).join(
        ' ',
      ),
    ).toMatch(/margins\.top/);
    expect(
      validateTemplateInput({ ...validTemplate, margins: { top: 0 } }),
    ).toEqual([]);
  });

  it('partial validation allows missing required fields but checks given ones', () => {
    expect(
      validateTemplateInput({ title: 'New title' }, { partial: true }),
    ).toEqual([]);
    expect(
      validateTemplateInput({ language: 'xx' }, { partial: true }).length,
    ).toBeGreaterThan(0);
  });
});

describe('templates.util search/pagination', () => {
  it('builds public where with active + filters + q OR', () => {
    const where = buildTemplateWhere({
      category: 'CV',
      subcategory: 'Bank-Job',
      language: 'EN',
      q: 'bank',
    }) as Record<string, unknown> & { OR: { title: unknown }[] };
    expect(where.active).toBe(true);
    expect(where.category).toBe('cv');
    expect(where.subcategory).toBe('bank-job');
    expect(where.language).toBe('en');
    expect(where.OR).toHaveLength(4);
    expect(where.OR[0].title).toEqual({
      contains: 'bank',
      mode: 'insensitive',
    });
  });

  it('ignoreCategory drops category for facet counts', () => {
    const where = buildTemplateWhere(
      { category: 'cv', language: 'bn' },
      { ignoreCategory: true },
    ) as Record<string, unknown> & { OR: { title: unknown }[] };
    expect(where.category).toBeUndefined();
    expect(where.language).toBe('bn');
    expect(where.active).toBe(true);
  });

  it('clamps pagination', () => {
    expect(parsePagination(undefined, undefined)).toEqual({
      page: 1,
      limit: 24,
      skip: 0,
    });
    expect(parsePagination('3', '10')).toEqual({
      page: 3,
      limit: 10,
      skip: 20,
    });
    expect(parsePagination('-2', '5000')).toEqual({
      page: 1,
      limit: 100,
      skip: 0,
    });
    expect(parsePagination('abc', 'xyz')).toEqual({
      page: 1,
      limit: 24,
      skip: 0,
    });
  });

  it('pagination meta', () => {
    expect(paginationMeta(4168, 2, 24)).toEqual({
      total: 4168,
      page: 2,
      limit: 24,
      totalPages: 174,
      hasNext: true,
      hasPrev: true,
    });
    expect(paginationMeta(0, 1, 24).totalPages).toBe(1);
  });
});

describe('templates.util helpers', () => {
  it('extracts unique placeholders', () => {
    expect(extractPlaceholders('{{name}} {{ phone }} {{name}}')).toEqual([
      'name',
      'phone',
    ]);
  });

  it('normalizes slugs', () => {
    expect(normalizeSlug('  Visiting Card (New!) ')).toBe('visiting-card-new');
  });

  it('finds first free duplicate slug', () => {
    expect(duplicateSlug('a-b', new Set())).toBe('a-b-copy');
    expect(duplicateSlug('a-b', new Set(['a-b-copy', 'a-b-copy-2']))).toBe(
      'a-b-copy-3',
    );
  });

  it('export strips id and timestamps', () => {
    const out = toExportTemplate({
      id: '1',
      slug: 'x',
      createdAt: 'a',
      updatedAt: 'b',
    });
    expect(out).toEqual({ slug: 'x' });
  });
});

describe('templates.util admin list + values', () => {
  const { buildTemplateWhere: btw, parseBooleanQuery: pbq, validateTemplateValues: vtv } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('./templates.util');

  it('public where forces active; admin includeInactive/active override', () => {
    expect(btw({})).toEqual({ active: true });
    expect(btw({ includeInactive: true })).toEqual({});
    expect(btw({ includeInactive: true, active: false })).toEqual({ active: false });
    expect(btw({ active: true })).toEqual({ active: true });
    expect(pbq('true')).toBe(true);
    expect(pbq('false')).toBe(false);
    expect(pbq(undefined)).toBeUndefined();
    expect(pbq('junk')).toBeUndefined();
  });

  it('validateTemplateValues strips unknown keys and checks required/select/tel', () => {
    const fields = [
      { key: 'full_name', label: 'নাম', type: 'text', required: true },
      { key: 'kind', label: 'ধরন', type: 'select', required: false, options: ['a', 'b'] },
      { key: 'phone', label: 'মোবাইল', type: 'tel', required: false },
      { key: 'agree', label: 'সম্মতি', type: 'checkbox', required: false },
    ];
    const ok = vtv(fields, {
      full_name: ' রহিম ', kind: 'a', phone: '01712345678',
      agree: true, evil: '<script>',
    });
    expect(ok.errors).toEqual([]);
    expect(ok.values).toEqual({
      full_name: 'রহিম', kind: 'a', phone: '01712345678', agree: 'হ্যাঁ',
    });
    const bad = vtv(fields, { kind: 'zzz', phone: '123' });
    expect(bad.errors.join(' ')).toMatch(/full_name/);
    expect(bad.errors.join(' ')).toMatch(/kind/);
    expect(bad.errors.join(' ')).toMatch(/phone/);
  });
});
