import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NotFoundException } from '@nestjs/common';
import { kindPicks, PICKS_SHOWN, TEMPLATE_KINDS } from './template-kinds';
import { TemplatesService } from './templates.service';
import { buildTemplateWhere } from './templates.util';

type Row = { slug: string; category: string; subcategory: string; language: string; featured?: boolean; title: string };
const library = JSON.parse(
  readFileSync(join(process.cwd(), 'prisma/seeds/templates.json'), 'utf8'),
) as Row[];

/** Just enough of Prisma's findMany for these filters. */
const fakeDb = (rows: Row[]) => ({
  findMany: ({ where, take }: any) =>
    Promise.resolve(
      rows
        .filter((r) =>
          Object.entries(where).every(([key, want]: [string, any]) => {
            const have = key === 'active' ? true : key === 'featured' ? !!r.featured : (r as any)[key];
            if (want?.in) return want.in.includes(have);
            if (want?.notIn) return !want.notIn.includes(have);
            return have === want;
          }),
        )
        .slice(0, take)
        .map((r) => ({ ...r })),
    ),
});
const service = (rows: Row[]) =>
  new (TemplatesService as any)({ template: fakeDb(rows) }, {}) as TemplatesService;
const slugs = async (rows: Row[], kind: string, language = 'bn') =>
  (await service(rows).picks(kind, language)).data.map((r: any) => r.slug);

describe('template kinds', () => {
  it.each(Object.keys(TEMPLATE_KINDS))('%s: six real designs of that kind in both languages', (id) => {
    const kind = TEMPLATE_KINDS[id];
    for (const language of ['bn', 'en']) {
      const picks = kindPicks(kind, language);
      expect(new Set(picks).size).toBe(PICKS_SHOWN);
      for (const slug of picks) {
        const row = library.find((t) => t.slug === slug);
        expect([slug, row?.category, row?.language]).toEqual([slug, kind.category, language]);
        if (kind.subs) expect(kind.subs).toContain(row!.subcategory);
      }
    }
  });

  it('shows our picks in our order', async () => {
    expect(await slugs(library, 'cv')).toEqual(kindPicks(TEMPLATE_KINDS.cv, 'bn'));
  });

  it('puts what an admin starred first and still shows six', async () => {
    const star = 'design-visiting-card-bn-festive-teal';
    const rows = library.map((t) => (t.slug === star ? { ...t, featured: true } : t));
    const shown = await slugs(rows, 'visiting-card');
    expect(shown).toHaveLength(PICKS_SHOWN);
    expect(shown.slice(0, 2)).toEqual([star, 'design-visiting-card-bn-corporate-royal']);
  });

  it('fills the page when the built-in designs were replaced', async () => {
    const own = Array.from({ length: 8 }, (_, i) => ({
      slug: `own-${i}`, category: 'design', subcategory: 'visiting-card', language: 'bn', title: `${i}`,
    }));
    expect(await slugs(own, 'visiting-card')).toHaveLength(PICKS_SHOWN);
  });

  it('refuses an unknown kind, also names every object has', async () => {
    for (const id of ['', 'nope', 'constructor']) {
      await expect(service(library).picks(id)).rejects.toBeInstanceOf(NotFoundException);
    }
  });

  it('lists everything of a kind, and keeps biodata out of job CVs', () => {
    expect(buildTemplateWhere({ kind: 'leave' })).toMatchObject({
      active: true, category: 'application', subcategory: { in: expect.arrayContaining(['leave-sick']) },
    });
    expect(buildTemplateWhere({ kind: 'cv' }).subcategory).toEqual({ notIn: ['marriage-biodata'] });
    expect(buildTemplateWhere({ kind: 'constructor', category: 'cv' })).toEqual({ active: true, category: 'cv' });
  });
});
