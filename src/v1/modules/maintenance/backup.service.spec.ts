import 'reflect-metadata';

jest.mock('../../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));
// ESM-only package; the schedule itself is not under test.
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as zlib from 'zlib';
import { Prisma } from '@prisma/client';
import { BackupService } from './backup.service';
import { SNAPSHOT_TABLES } from './snapshot';

/** In-memory stand-in for the database, one array per model. */
function fakeDb(seed: Record<string, any[]> = {}) {
  const rows: Record<string, any[]> = {};
  const db: any = { rows, $executeRawUnsafe: jest.fn(async () => 1) };
  for (const { delegate } of SNAPSHOT_TABLES) {
    rows[delegate] = (seed[delegate] ?? []).map((r) => ({ ...r }));
    db[delegate] = {
      findMany: jest.fn(async () => rows[delegate].map((r) => ({ ...r }))),
      createMany: jest.fn(async ({ data }: any) => {
        rows[delegate].push(...data);
        return { count: data.length };
      }),
      update: jest.fn(async ({ where, data }: any) =>
        Object.assign(rows[delegate].find((r) => r.id === where.id), data)),
      deleteMany: jest.fn(async ({ where }: any) => {
        rows[delegate] = rows[delegate].filter((r) => where.id.notIn.includes(r.id));
        return { count: 0 };
      }),
    };
  }
  db.$transaction = jest.fn(async (work: any) => work(db));
  return db;
}

const oneRowEverywhere = () =>
  Object.fromEntries(
    SNAPSHOT_TABLES.map(({ delegate }) => [delegate, [{ id: `${delegate}-1` }]]),
  );

let dir: string;
const saved = { PATH: process.env.PATH, DB: process.env.DATABASE_URL };
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-spec-'));
  process.env.BACKUP_DIR = dir;
  process.env.DATABASE_URL = 'postgres://nobody:nobody@127.0.0.1:1/none';
  process.env.PATH = dir; // no pg_dump, as on the shop's server
});
afterEach(() => {
  process.env.PATH = saved.PATH;
  process.env.DATABASE_URL = saved.DB;
  delete process.env.BACKUP_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

const files = () => fs.readdirSync(dir).sort();
const read = (file: string) =>
  JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf-8'));
const emptyDump = 'db_backup_2026-12-25T14-26-52-698Z.sql.gz';

describe('database backups', () => {
  it('covers every model in the schema', () => {
    expect(SNAPSHOT_TABLES.map((t) => t.model).sort()).toEqual(
      Prisma.dmmf.datamodel.models.map((m) => m.name).sort(),
    );
  });

  it('without pg_dump writes one complete snapshot and no empty file', async () => {
    const service = new BackupService(fakeDb(oneRowEverywhere()));
    const file = await service.dumpDatabase();

    await new Promise((r) => setTimeout(r, 100)); // late stream writes
    expect(files()).toEqual([path.basename(file)]);
    expect(file.endsWith('.json.gz')).toBe(true);
    const snapshot = read(file);
    for (const { key } of SNAPSHOT_TABLES) {
      expect(snapshot.data[key]).toHaveLength(1);
      expect(snapshot.meta.counts[key]).toBe(1);
    }
  });

  it('records a failed backup and leaves nothing behind', async () => {
    const db = fakeDb();
    db.order.findMany.mockRejectedValue(new Error('connection lost'));
    const service = new BackupService(db);

    await expect(service.dumpDatabase()).rejects.toThrow('connection lost');
    const stats = await service.getBackupStats();
    expect(stats.count).toBe(0);
    expect(stats.lastFailure?.message).toContain('connection lost');

    db.order.findMany.mockResolvedValue([]);
    await service.dumpDatabase();
    expect((await service.getBackupStats()).lastFailure).toBeNull();
  });

  it('flags an empty file, skips it as latest and refuses to restore it', async () => {
    const service = new BackupService(fakeDb(oneRowEverywhere()));
    const good = path.basename(await service.dumpDatabase());
    fs.writeFileSync(path.join(dir, emptyDump), zlib.gzipSync(''));

    const stats = await service.getBackupStats();
    expect(stats.files.find((f) => f.filename === emptyDump)?.usable).toBe(false);
    expect(stats.latest?.filename).toBe(good);
    await expect(service.restoreFromBackup(emptyDump)).rejects.toThrow(/empty/i);
  });
});

describe('restoring a snapshot', () => {
  const takeBackup = async (seed: Record<string, any[]>) =>
    path.basename(await new BackupService(fakeDb(seed)).dumpDatabase());

  it('brings every table back into an empty database', async () => {
    const file = await takeBackup(oneRowEverywhere());
    const target = fakeDb();

    const result = await new BackupService(target).restoreFromBackup(file);

    expect(result.success).toBe(true);
    for (const { delegate, key } of SNAPSHOT_TABLES) {
      expect(target.rows[delegate]).toHaveLength(1);
      expect(result.restored[key]).toBe(1);
    }
    // New orders must be numbered after the restored ones.
    expect(target.$executeRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('setval'));
  });

  it('keeps newer rows, matches by natural key and saves a copy first', async () => {
    const file = await takeBackup({
      kiosk: [{ id: 'old-id', deviceId: 'SHOP-1', name: 'From backup',
        priceOverrides: null, printers: [], dropped: 'column' }],
      config: [{ id: 'cfg-backup' }],
    });
    const target = fakeDb({
      kiosk: [{ id: 'new-id', deviceId: 'SHOP-1', name: 'Changed' }],
      config: [{ id: 'cfg-seeded-on-boot' }],
      order: [{ id: 'taken-after-backup' }],
    });

    const result = await new BackupService(target).restoreFromBackup(file);

    expect(target.rows.kiosk).toEqual([expect.objectContaining(
      { id: 'old-id', deviceId: 'SHOP-1', name: 'From backup' })]);
    expect(target.rows.kiosk[0].priceOverrides).toBe(Prisma.DbNull);
    expect(target.rows.kiosk[0]).not.toHaveProperty('dropped');
    expect(target.rows.config.map((r: any) => r.id)).toEqual(['cfg-backup']);
    expect(target.rows.order.map((r: any) => r.id)).toEqual(['taken-after-backup']);
    const copy = read(path.join(dir, result.safetyBackup as string));
    expect(copy.data.kiosks[0].name).toBe('Changed');
  });
});
