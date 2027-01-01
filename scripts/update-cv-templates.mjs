#!/usr/bin/env node
// One-off: gives the builtin CVs already in a database a photo and editable
// suggested wording (new ones get both from seed-templates.mjs). Only `body`,
// `fields` and `style` change; CVs an admin edited or uploaded are left alone.
//   node scripts/update-cv-templates.mjs           # report only
//   node scripts/update-cv-templates.mjs --write [--backup file.json]
import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(mkdtempSync(join(tmpdir(), 'cvs-')), 'templates.json');
execFileSync(process.execPath, [join(root, 'scripts/generate-templates.mjs'), '--out', out], { stdio: 'ignore' });
const next = new Map(JSON.parse(readFileSync(out, 'utf8')).filter((t) => t.category === 'cv').map((t) => [t.slug, t]));

/** The old body: today's without the photo, plus the two fixed hints. */
const hint = (text) => `<p class="muted">${String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`;
function oldBody(t) {
  const suggested = Object.fromEntries(t.fields.map((f) => [f.key, f.defaultValue]));
  return t.body
    .replace('<img class="cv-photo" src="{{photo}}" alt=""/>\n', '')
    .replace('<span style="white-space:pre-line">{{objective}}</span></p>', () => `{{objective}}</p>${hint(suggested.objective)}`)
    .replace('{{skills}}</span></p>', () => `{{skills}}</span></p>${hint(suggested.skills)}`);
}

const write = process.argv.includes('--write');
const backupAt = process.argv.indexOf('--backup');
const backup = backupAt > 0 ? resolve(process.argv[backupAt + 1]) : join(root, 'scripts/cv-templates.backup.json');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  const rows = await prisma.template.findMany({
    where: { slug: { in: [...next.keys()] } },
    select: { id: true, slug: true, body: true, fields: true, style: true },
  });
  const done = rows.filter((r) => r.body === next.get(r.slug).body).length;
  const outdated = rows.filter((r) => r.body === oldBody(next.get(r.slug)));
  console.log(`CVs: ${next.size} builtin, ${rows.length} in database, ${done} already new, ${outdated.length} to update, ${rows.length - done - outdated.length} changed by an admin (left alone).`);
  if (!write) {
    console.log('Nothing written. Run again with --write to update them.');
  } else if (outdated.length) {
    // What was there, to put back if needed. `wx` never overwrites a backup.
    writeFileSync(backup, JSON.stringify(outdated), { flag: 'wx' });
    for (let i = 0; i < outdated.length; i += 100) {
      await prisma.$transaction(outdated.slice(i, i + 100).map((r) => {
        const { body, fields, style } = next.get(r.slug);
        return prisma.template.update({ where: { id: r.id }, data: { body, fields, style, version: { increment: 1 } } });
      }));
    }
    console.log(`Updated ${outdated.length} CVs.`);
  }
} finally {
  await prisma.$disconnect();
}
