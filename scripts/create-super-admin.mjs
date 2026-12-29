#!/usr/bin/env node
// Creates the first super admin, or lets a locked-out one back in.
//   npm run admin:create -- owner@example.com "Owner name"
// Asks for the password (12+ characters) without showing it. Running it
// for an existing account makes that account super admin, sets the new
// password and signs it out everywhere.
import 'dotenv/config';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import bcrypt from 'bcrypt';

const [, , emailArg, nameArg] = process.argv;
const email = String(emailArg ?? '').trim().toLowerCase();
const stop = (message) => { console.error(message); process.exit(1); };
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  stop('Usage: npm run admin:create -- owner@example.com "Owner name"');
}
if (!process.env.DATABASE_URL) stop('DATABASE_URL is not set.');

let hidden = false;
const output = new Writable({
  write(chunk, _enc, done) { if (!hidden) process.stdout.write(chunk); done(); },
});
const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
async function ask(question, secret = false) {
  process.stdout.write(question);
  hidden = secret;
  const { value } = await lines.next();
  hidden = false;
  if (secret) process.stdout.write('\n');
  return String(value ?? '');
}

const { PrismaClient } = await import('@prisma/client');
const { PrismaPg } = await import('@prisma/adapter-pg');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
try {
  const existing = await db.user.findUnique({ where: { email } });
  console.log(`Database: ${new URL(process.env.DATABASE_URL).host}`);
  console.log(existing
    ? `${email} exists (${existing.role}). It becomes super admin with a new password.`
    : `${email} will be created as super admin.`);
  if ((await ask('Type yes to continue: ')).trim().toLowerCase() !== 'yes') stop('Nothing changed.');
  const password = await ask('New password: ', true);
  if (password.length < 12) stop('At least 12 characters, please. Nothing changed.');
  if (await ask('Again: ', true) !== password) stop('The two do not match. Nothing changed.');
  const data = {
    password: await bcrypt.hash(password, 10), role: 'SUPER_ADMIN', isApproved: true,
    ...(nameArg ? { name: nameArg.trim().slice(0, 200) } : {}),
  };
  await db.user.upsert({
    where: { email },
    create: { email, ...data },
    update: { ...data, tokenVersion: { increment: 1 },
      passwordResetTokenHash: null, passwordResetExpiresAt: null },
  });
  console.log(`Done. Sign in at /admin/login as ${email}.`);
} finally {
  rl.close();
  await db.$disconnect();
}
