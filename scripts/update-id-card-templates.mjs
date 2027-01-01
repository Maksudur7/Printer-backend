#!/usr/bin/env node
// One-off: replaces only the `body` of the builtin ID card templates with the
// layout that fits a 54x86mm card. Title, active, featured and everything else
// stay as they are; rows whose body an admin changed are left alone.
//   node scripts/update-id-card-templates.mjs           # report only
//   node scripts/update-id-card-templates.mjs --write   # update the database
import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(mkdtempSync(join(tmpdir(), 'id-cards-')), 'templates.json');
execFileSync(process.execPath, [join(root, 'scripts/generate-templates.mjs'), '--out', out], { stdio: 'ignore' });
const next = new Map(
  JSON.parse(readFileSync(out, 'utf8'))
    .filter((t) => t.subcategory.startsWith('id-card-'))
    .map((t) => [t.slug, t.body]),
);

// The photo box of the old layout: only untouched builtin rows still have it.
const OLD_LAYOUT = 'width:62px;height:76px';
const write = process.argv.includes('--write');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

try {
  const rows = await prisma.template.findMany({
    where: { slug: { in: [...next.keys()] } },
    select: { id: true, slug: true, body: true },
  });
  const outdated = rows.filter((r) => r.body.includes(OLD_LAYOUT));
  console.log(`ID card templates: ${next.size} builtin, ${rows.length} in database, ${outdated.length} with the old layout.`);
  if (!write) {
    console.log('Nothing written. Run again with --write to update the body of those rows.');
  } else {
    if (outdated.length) {
      // Old bodies, to put back if needed. `wx` never overwrites an earlier backup.
      writeFileSync(join(root, 'scripts/id-card-templates.backup.json'),
        JSON.stringify(outdated), { flag: 'wx' });
    }
    for (const r of outdated) {
      await prisma.template.update({ where: { id: r.id }, data: { body: next.get(r.slug), version: { increment: 1 } } });
    }
    console.log(`Updated ${outdated.length} rows.`);
  }
} finally {
  await prisma.$disconnect();
}
