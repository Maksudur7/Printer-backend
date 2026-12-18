jest.mock('../../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));
jest.mock('../../shared/storage/storage.service', () => ({
  StorageService: class {},
}));

import {
  sanitizeTemplateMarkup,
  sniffAssetKind,
  validateTemplateAsset,
} from './template-asset.util';
import { TemplatesService } from './templates.service';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const PDF = Buffer.from('%PDF-1.7\n...');

describe('template asset validation', () => {
  it('sniffs by content, extension must agree', () => {
    expect(sniffAssetKind(PNG)).toBe('png');
    expect(sniffAssetKind(JPG)).toBe('jpg');
    expect(sniffAssetKind(PDF)).toBe('pdf');
    expect(sniffAssetKind(Buffer.from('<svg xmlns="x"></svg>'))).toBe('svg');
    expect(sniffAssetKind(Buffer.from('{"a":1}'))).toBe('json');
    expect(sniffAssetKind(Buffer.from('<div>hi</div>'))).toBe('html');
    expect(
      validateTemplateAsset({ originalname: 'card.png', buffer: PNG }).kind,
    ).toBe('png');
    expect(() =>
      validateTemplateAsset({ originalname: 'card.png', buffer: PDF }),
    ).toThrow(/does not match/);
    expect(() =>
      validateTemplateAsset({ originalname: 'evil.exe', buffer: PNG }),
    ).toThrow(/Only PNG/);
    expect(() =>
      validateTemplateAsset({
        originalname: 'x.json',
        buffer: Buffer.from('{no'),
      }),
    ).toThrow();
  });

  it('sanitizes script/event/javascript: from HTML and SVG', () => {
    const dirty =
      '<div onclick="steal()"><script>alert(1)</script>' +
      '<a href="javascript:alert(1)">x</a>' +
      '<svg><foreignObject><div>hi</div></foreignObject>' +
      '<circle onload="x()"/></svg>' +
      '<iframe src="https://evil.example"></iframe>' +
      '<p style="color:red;behavior:url(x)">ok {{name}}</p></div>';
    const clean = sanitizeTemplateMarkup(dirty);
    expect(clean).not.toMatch(
      /script|onclick|onload|javascript:|iframe|foreignObject/i,
    );
    expect(clean).toContain('{{name}}');
    expect(clean).toContain('color:red');
  });
});

describe('TemplatesService featured + asset upload', () => {
  function mockService() {
    const rows: any[] = [];
    const saved: any[] = [];
    const prisma: any = {
      template: {
        findMany: async (args: any) => {
          rows.push({ __listArgs: args });
          return [];
        },
        count: async () => 0,
        groupBy: async () => [],
        findUnique: async ({ where }: any) =>
          rows.find((r) => r.id === where.id || r.slug === where.slug) ?? null,
        create: async ({ data }: any) => {
          const row = { id: 'tpl-1', ...data };
          rows.push(row);
          return row;
        },
        update: async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id);
          Object.assign(row, data);
          return row;
        },
      },
    };
    const storage: any = {
      saveFile: async (key: string, buf: Buffer, type: string) => {
        saved.push({ key, size: buf.length, type });
        return key;
      },
      getSignedUrl: (key: string) => `https://files.example/${key}?sig=x`,
    };
    return { svc: new TemplatesService(prisma, storage), rows, saved };
  }

  it('list orders featured first', async () => {
    const { svc, rows } = mockService();
    await svc.list({});
    expect(rows[0].__listArgs.orderBy[0]).toEqual({ featured: 'desc' });
    expect(rows[0].__listArgs.select.featured).toBe(true);
  });

  it('upload PNG creates inactive template with asset + previewUrl', async () => {
    const { svc, saved } = mockService();
    const created: any = await svc.uploadAsset(
      { originalname: 'visiting.png', buffer: PNG },
      {
        title: 'Golden Visiting Card',
        category: 'design',
        subcategory: 'visiting-card',
        paper: 'Card',
      },
    );
    expect(created.assetKind).toBe('png');
    expect(created.assetPath).toMatch(
      /^templates\/assets\/golden-visiting-card-/,
    );
    expect(created.active).toBe(false);
    expect(created.fields).toEqual([]);
    expect(created.previewUrl).toContain('files.example');
    expect(saved[0].type).toBe('image/png');
  });

  it('upload HTML sanitizes, auto-fields from placeholders', async () => {
    const { svc } = mockService();
    const html = Buffer.from(
      '<html><head><style>.a{color:red}</style></head>' +
        '<body><script>x()</script><p class="a">{{full_name}}</p></body></html>',
    );
    const created: any = await svc.uploadAsset(
      { originalname: 'letter.html', buffer: html },
      {
        title: 'Leave Letter',
        category: 'application',
        subcategory: 'leave',
        active: 'true',
      },
    );
    expect(created.body).toContain('{{full_name}}');
    expect(created.body).not.toMatch(/script/i);
    expect(created.style).toContain('color:red');
    expect(created.fields[0].key).toBe('full_name');
    expect(created.active).toBe(true);
  });

  it('upload JSON template definition (Figma/Canva-style export)', async () => {
    const { svc } = mockService();
    const json = Buffer.from(
      JSON.stringify({
        title: 'Memo Design',
        category: 'design',
        subcategory: 'cash-memo',
        body: '<div>{{shop_name}}</div>',
        fields: [
          { key: 'shop_name', label: 'Shop', type: 'text', required: true },
        ],
      }),
    );
    const created: any = await svc.uploadAsset(
      { originalname: 'memo.json', buffer: json },
      {},
    );
    expect(created.title).toBe('Memo Design');
    expect(created.assetKind).toBe('json');
    expect(created.fields[0].key).toBe('shop_name');
  });

  it('setFeatured toggles and validates', async () => {
    const { svc, rows } = mockService();
    rows.push({ id: 'tpl-9', slug: 'x', featured: false });
    const updated: any = await svc.setFeatured('tpl-9', true);
    expect(updated.featured).toBe(true);
    await expect(svc.setFeatured('tpl-9', 'yes' as any)).rejects.toBeTruthy();
    await expect(svc.setFeatured('missing', true)).rejects.toBeTruthy();
  });
});
