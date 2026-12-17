#!/usr/bin/env node
// Imports prisma/seeds/templates.json into the Template table (upsert by
// slug, chunked transactions). Run after `prisma migrate deploy`:
//   npm run templates:generate   # (re)build the JSON library
//   npm run templates:seed       # upsert into DATABASE_URL
//   node scripts/seed-templates.mjs --dry-run   # validate only, no DB
import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fileArg = process.argv.indexOf('--file');
const FILE = fileArg > -1
  ? resolve(process.argv[fileArg + 1])
  : resolve(root, 'prisma/seeds/templates.json');
const dryRun = process.argv.includes('--dry-run');

if (!existsSync(FILE)) execFileSync(process.execPath, [resolve(root,'scripts/generate-templates.mjs')], {stdio:'inherit'});
const templates = JSON.parse(readFileSync(FILE, 'utf8'));
if (!Array.isArray(templates) || templates.length === 0) {
  console.error(`${FILE} does not contain a non-empty template array`);
  process.exit(1);
}

// Validate before touching the DB: unique slugs, placeholders have fields.
const slugs = new Set();
const problems = [];
for (const tpl of templates) {
  if (!tpl.slug || slugs.has(tpl.slug)) problems.push(`duplicate/missing slug: ${tpl.slug}`);
  slugs.add(tpl.slug);
  const keys = new Set((tpl.fields || []).map((f) => f.key));
  for (const m of String(tpl.body || '').matchAll(/\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g)) {
    if (!keys.has(m[1])) problems.push(`${tpl.slug}: placeholder {{${m[1]}}} has no field`);
  }
}
if (problems.length) {
  console.error(`Seed validation failed:\n${problems.slice(0, 20).join('\n')}`);
  process.exit(1);
}

const byCategory = {};
for (const tpl of templates) byCategory[tpl.category] = (byCategory[tpl.category] || 0) + 1;
console.log(`${templates.length} templates validated`, byCategory);
if (dryRun) {
  console.log('Dry run: no database writes.');
  process.exit(0);
}

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set; cannot seed templates.');
  process.exit(1);
}

const { PrismaClient } = await import('@prisma/client');
const { PrismaPg } = await import('@prisma/adapter-pg');
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

try {
  if (!prisma.template) {
    throw new Error('Prisma client has no Template model — run `npx prisma generate` and apply the templates migration first.');
  }
  const CHUNK = 100;
  let done = 0;
  for (let i = 0; i < templates.length; i += CHUNK) {
    const chunk = templates.slice(i, i + CHUNK);
    await prisma.$transaction(
      chunk.map((tpl) => {
        const { id, createdAt, updatedAt, ...data } = tpl;
        return prisma.template.upsert({
          where: { slug: tpl.slug },
          create: data,
          update: data,
        });
      }),
    );
    done += chunk.length;
    console.log(`Seeded ${done}/${templates.length}`);
  }
  const total = await prisma.template.count();
  console.log(`Done. Template table now holds ${total} rows.`);
} finally {
  await prisma.$disconnect();
}
