# Template Library

Built-in library of **4,168** print-ready Bangladesh templates (bn + en),
generated from a purpose × language × style × variant/theme matrix.
Every template has a distinct slug/title/body, a field schema
(`[{key,label,type,required,placeholder}]`) matching the `{{key}}`
placeholders in its HTML body, CSS in `style`, and exact print specs
(paper, orientation, margins in mm, font). Design templates carry real
visual layouts (gradients, SVG shapes/patterns, typography) at exact
print sizes in the `@page` rule (e.g. visiting card 89×54mm, ID card
54×86mm, banner 914×610mm, signboard 1219×305mm).

## Counts

| Category    | Subcategories | bn  | en  | Total |
|-------------|---------------|-----|-----|-------|
| cv          | 32 professions | 384 | 384 | 768   |
| application | 44 purposes    | 352 | 352 | 704   |
| letter      | 30 types       | 240 | 240 | 480   |
| legal       | 20 deeds       | 160 | 160 | 320   |
| official    | 24 formats     | 192 | 192 | 384   |
| design      | 27 types × 7 styles (modern/classic/bold/minimal/islamic/festive/corporate) × 4 colour themes | 756 | 756 | 1,512 |
| **Total**   |               | 2,084 | 2,084 | **4,168** |

Document styles: classic / modern / minimal / formal. CV variants:
skills-first / experience-first / education-first. Other documents:
standard / detailed (enclosures, extra clauses, copy-to list).

## Generate & seed

```bash
npm run templates:generate   # scripts/generate-templates.mjs -> prisma/seeds/templates.json
npx prisma migrate deploy    # applies 20261218030000_templates
npx prisma generate
npm run templates:seed       # upsert by slug (chunked); --dry-run validates only
```

The generator self-checks: unique slug/title/body, every placeholder has
a field, every field is used, no lorem ipsum, total ≥ 4,000.

## API

Public (active templates only):

- `GET /v1/templates?category=&subcategory=&language=&q=&page=&limit=`
  → `{data (summary, no body), total, page, limit, totalPages, hasNext,
  hasPrev, counts:{total, byCategory}}` (limit clamped to 100)
- `GET /v1/templates/categories` → category → subcategory → language counts
- `GET /v1/templates/:slug` → full template incl. fields/body/style

Admin (`JwtAuthGuard` + `RolesGuard`, ADMIN/SUPER_ADMIN):

- `POST /v1/templates` — create (409 on duplicate slug)
- `PUT /v1/templates/:id` — update merged record, bumps `version`
- `DELETE /v1/templates/:id`
- `POST /v1/templates/:id/duplicate` — inactive admin draft copy
- `GET /v1/templates/export/all` — all templates, id/timestamps stripped
- `POST /v1/templates/import` — bulk upsert by slug
  (`{templates:[...]}`; invalid rows reported, valid rows written.
  New templates arrive as drafts; an import never publishes one.
  Send in chunks of ~25–50 — JSON body limit; use the seed script for
  the full library.)

Validation (`templates.util.ts`, unit-tested): slug/category/language/
paper/orientation/source enums, field schema (unique snake_case keys,
known types, select options), body placeholders ⊆ field keys, margins
0–60mm.
