import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { pipeline } from 'stream/promises';
import { retentionDays, retentionCutoff } from '../../common/retention';
import { readSnapshot, writeSnapshot, Snapshot } from './snapshot';

export interface BackupStatItem {
  filename: string;
  sizeMb: string;
  sizeBytes: number;
  createdAt: Date;
  type: 'pg_dump' | 'snapshot';
  /** false = empty or cut short: cannot be restored. */
  usable: boolean;
}

export interface RestoreResult {
  success: boolean;
  message: string;
  /** Rows restored per table (snapshot backups only). */
  restored: Record<string, number>;
  /** Copy of the database taken just before restoring. */
  safetyBackup: string | null;
}

const FAILURE_FILE = 'last-failure.json';
/** Restores and snapshots outlast Prisma's 5 s transaction default. */
const LONG_TRANSACTION = { timeout: 10 * 60_000, maxWait: 30_000 };

/** Uncompressed length from the gzip trailer; 0 = nothing inside. */
function gzipContentSize(file: string): number {
  const size = fs.statSync(file).size;
  if (size < 20) return 0;
  const trailer = Buffer.alloc(4);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, trailer, 0, 4, size - 4);
  } finally {
    fs.closeSync(fd);
  }
  return trailer.readUInt32LE(0);
}

@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);
  private readonly BACKUP_DIR: string;
  private readonly UPLOAD_DIR: string;

  constructor(private readonly prisma: PrismaService) {
    this.BACKUP_DIR = process.env.BACKUP_DIR || path.resolve(process.cwd(), 'backups');
    if (!fs.existsSync(this.BACKUP_DIR)) {
      fs.mkdirSync(this.BACKUP_DIR, { recursive: true });
    }

    // Resolve upload directory flexibly across cwd and parent cwd
    const localUploads = path.resolve(process.cwd(), 'uploads');
    const parentUploads = path.resolve(process.cwd(), '..', 'uploads');
    if (fs.existsSync(localUploads)) {
      this.UPLOAD_DIR = localUploads;
    } else if (fs.existsSync(parentUploads)) {
      this.UPLOAD_DIR = parentUploads;
    } else {
      this.UPLOAD_DIR = localUploads;
      fs.mkdirSync(this.UPLOAD_DIR, { recursive: true });
    }

    this.logger.log(`💾 BackupService initialized.`);
    this.logger.log(`📁 Backup storage directory: ${this.BACKUP_DIR}`);
    this.logger.log(`📁 Upload storage directory: ${this.UPLOAD_DIR}`);
  }

  // ─── রাত ২টায় DB Dump Cron ──────────────────────────────────
  @Cron('0 2 * * *')
  async runNightlyBackup(): Promise<string> {
    this.logger.log('🔄 [CRON 02:00] Nightly database backup starting...');
    try {
      const dumpPath = await this.dumpDatabase();
      await this.cleanOldBackups(retentionDays('backups'));
      this.logger.log(`✅ Nightly DB backup completed successfully: ${dumpPath}`);
      return dumpPath;
    } catch (err: any) {
      this.logger.error(`❌ Nightly DB backup failed: ${err.message}`, err.stack);
      throw err;
    }
  }

  // ─── প্রতি রাত ৩টায় পুরনো ফাইল ও রিটেনশন পলিসি মুছা ─────────────────
  @Cron('0 3 * * *')
  async runFileCleanup(): Promise<{
    deletedFiles: Record<string, number>;
    totalDeletedFiles: number;
    updatedRecords: { photos: number; designs: number; documents: number };
  }> {
    this.logger.log('🧹 [CRON 03:00] File retention cleanup starting...');
    const now = new Date();
    const deletedFiles: Record<string, number> = {};

    // Retention windows: single source in common/retention.ts
    // (originals 7d, processed/sheets/thumbnails 30d, design/document
    // 90d, staging 1d; env-overridable). DB nullification below uses
    // the same constants so files and paths expire together.
    deletedFiles['photos/originals'] = await this._deleteOldFiles('photos/originals', retentionDays('originals'), now);
    deletedFiles['photos/staging'] = await this._deleteOldFiles('staging', retentionDays('staging'), now);
    deletedFiles['photos/processed'] = await this._deleteOldFiles('photos/processed', retentionDays('processed'), now);
    deletedFiles['photos/sheets'] = await this._deleteOldFiles('photos/sheets', retentionDays('processed'), now);
    deletedFiles['designs/print'] = await this._deleteOldFiles('designs/print', retentionDays('designs'), now);
    deletedFiles['designs/print-files'] = await this._deleteOldFiles('designs/print-files', retentionDays('designs'), now);
    deletedFiles['designs/preview'] = await this._deleteOldFiles('designs/preview', retentionDays('designs'), now);
    deletedFiles['documents'] = await this._deleteOldFiles('documents', retentionDays('documents'), now);
    deletedFiles['documents/output'] = await this._deleteOldFiles('documents/output', retentionDays('documents'), now);
    deletedFiles['documents/preview'] = await this._deleteOldFiles('documents/preview', retentionDays('documents'), now);
    deletedFiles['photos/thumbnails'] = await this._deleteOldFiles('photos/thumbnails', retentionDays('processed'), now);
    // CVs, cards and applications: the finished pages, and the photo a
    // customer put on one (already copied into the order when it is placed).
    // templates/assets is our own artwork and stays.
    deletedFiles['templates/output'] = await this._deleteOldFiles('templates/output', retentionDays('documents'), now);
    deletedFiles['templates/preview'] = await this._deleteOldFiles('templates/preview', retentionDays('documents'), now);
    deletedFiles['templates/photos'] = await this._deleteOldFiles('templates/photos', retentionDays('originals'), now);
    // General-print uploads are stored directly under uploads/ root
    // (order/upload) — previously never deleted, so customer files
    // outlived the 7d originals policy forever.
    deletedFiles['uploads-root'] = await this._deleteOldRootFiles(
      retentionDays('originals'), now);

    // 4. DB-তে path null করে দেওয়া (records অক্ষত থাকে analytics-এর জন্য, শুধু file paths null হয়)
    const updatedRecords = await this._nullifyExpiredPaths(now);

    const totalDeletedFiles = Object.values(deletedFiles).reduce((sum, n) => sum + n, 0);

    this.logger.log(
      `✅ File retention cleanup completed: ${totalDeletedFiles} files deleted across directories. ` +
      `Updated DB paths: ${updatedRecords.photos} photos, ${updatedRecords.designs} designs, ${updatedRecords.documents} documents.`,
    );

    return {
      deletedFiles,
      totalDeletedFiles,
      updatedRecords,
    };
  }

  // ─── Database Dump (pg_dump with Fallback Snapshot) ──────────────────
  /** A failure is remembered and shown to admins until a backup works. */
  async dumpDatabase(label = ''): Promise<string> {
    const failureFile = path.join(this.BACKUP_DIR, FAILURE_FILE);
    try {
      const file = await this._dump(label);
      fs.rmSync(failureFile, { force: true });
      return file;
    } catch (err: any) {
      fs.writeFileSync(failureFile, JSON.stringify({
        at: new Date().toISOString(), message: String(err.message).slice(0, 500),
      }));
      throw err;
    }
  }

  private async _dump(label: string): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-') + label;
    const dbUrl = process.env.DATABASE_URL?.trim();

    if (!dbUrl) {
      throw new Error('DATABASE_URL environment variable is not set');
    }

    // Try pg_dump first
    try {
      const outputPath = path.join(this.BACKUP_DIR, `db_backup_${timestamp}.sql.gz`);
      await this._dumpWithPgDump(dbUrl, outputPath);
      this.logger.log(`✅ pg_dump backup generated: ${outputPath}`);
      return outputPath;
    } catch (pgError: any) {
      this.logger.warn(
        `⚠️ pg_dump command not available or failed (${pgError.message}). Falling back to Prisma database snapshot...`,
      );
      const outputPath = path.join(this.BACKUP_DIR, `db_backup_${timestamp}.json.gz`);
      await this._dumpWithPrismaSnapshot(outputPath);
      this.logger.log(`✅ Prisma snapshot backup generated: ${outputPath}`);
      return outputPath;
    }
  }

  /** The file appears under its real name only once it is complete. */
  private async _dumpWithPgDump(dbUrl: string, outputPath: string): Promise<void> {
    const partial = `${outputPath}.partial`;
    const child = spawn('pg_dump', [dbUrl], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    let stderr = '';
    child.stderr?.on('data', (chunk) => (stderr += chunk.toString()));
    const exited = new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => resolve(code ?? 1));
    });
    // Wait for both, even on failure, so nothing writes after cleanup.
    const [written, exit] = await Promise.allSettled([
      pipeline(child.stdout!, zlib.createGzip({ level: 9 }), fs.createWriteStream(partial)),
      exited,
    ]);
    try {
      if (exit.status === 'rejected') throw exit.reason;
      if (exit.value !== 0) {
        throw new Error(`pg_dump exited with code ${exit.value}: ${stderr.slice(0, 2000)}`);
      }
      if (written.status === 'rejected') throw written.reason;
      if (!gzipContentSize(partial)) throw new Error('pg_dump produced an empty file');
      fs.renameSync(partial, outputPath);
    } finally {
      fs.rmSync(partial, { force: true });
    }
  }

  private async _dumpWithPrismaSnapshot(outputPath: string): Promise<void> {
    const snapshot: Snapshot = await (this.prisma as any).$transaction(
      (tx: any) => readSnapshot(tx),
      { ...LONG_TRANSACTION, isolationLevel: 'RepeatableRead' },
    );
    const partial = `${outputPath}.partial`;
    try {
      fs.writeFileSync(
        partial,
        zlib.gzipSync(Buffer.from(JSON.stringify(snapshot), 'utf-8'), { level: 9 }),
      );
      // Read it back: a backup nobody can open is not a backup.
      this._readSnapshotFile(partial);
      fs.renameSync(partial, outputPath);
    } finally {
      fs.rmSync(partial, { force: true });
    }
  }

  private _readSnapshotFile(file: string): Snapshot {
    let snapshot: Snapshot;
    try {
      snapshot = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf-8'));
    } catch {
      throw new BadRequestException('Backup file is damaged and cannot be read');
    }
    if (!snapshot?.data) {
      throw new BadRequestException('Invalid snapshot structure: missing data payload');
    }
    return snapshot;
  }

  // ─── Backup Stats (Admin Dashboard) ──────────────────────────
  async getBackupStats(): Promise<{
    count: number;
    latest: BackupStatItem | null;
    files: BackupStatItem[];
    lastFailure: { at: string; message: string } | null;
  }> {
    if (!fs.existsSync(this.BACKUP_DIR)) {
      return { count: 0, latest: null, files: [], lastFailure: null };
    }

    const files = fs
      .readdirSync(this.BACKUP_DIR)
      .filter((f) => f.endsWith('.sql.gz') || f.endsWith('.json.gz'))
      .map((f): BackupStatItem => {
        const full = path.join(this.BACKUP_DIR, f);
        const stat = fs.statSync(full);
        return {
          filename: f,
          sizeMb: (stat.size / (1024 * 1024)).toFixed(2),
          sizeBytes: stat.size,
          createdAt: stat.mtime,
          type: f.endsWith('.sql.gz') ? 'pg_dump' : 'snapshot',
          usable: gzipContentSize(full) > 0,
        };
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    let lastFailure: { at: string; message: string } | null = null;
    try {
      lastFailure = JSON.parse(
        fs.readFileSync(path.join(this.BACKUP_DIR, FAILURE_FILE), 'utf-8'));
    } catch {
      // no failure recorded
    }

    return {
      count: files.length,
      latest: files.find((f) => f.usable) || null,
      files,
      lastFailure,
    };
  }

  // ─── Restore (Admin Triggered) ───────────────────────────────
  async restoreFromBackup(filename: string): Promise<RestoreResult> {
    const safeFilename = path.basename(filename);
    const backupPath = path.join(this.BACKUP_DIR, safeFilename);

    if (!fs.existsSync(backupPath)) {
      throw new NotFoundException(`Backup file not found: ${safeFilename}`);
    }
    const isSql = safeFilename.endsWith('.sql.gz');
    if (!isSql && !safeFilename.endsWith('.json.gz')) {
      throw new BadRequestException('Unsupported backup format. Must be .sql.gz or .json.gz');
    }
    if (!gzipContentSize(backupPath)) {
      throw new BadRequestException(`${safeFilename} is empty; nothing to restore`);
    }
    // Read the file before touching anything, then keep a way back.
    const snapshot = isSql ? null : this._readSnapshotFile(backupPath);
    const safetyBackup = path.basename(await this.dumpDatabase('_before-restore'));

    if (!snapshot) {
      await this._restorePgDump(backupPath, safeFilename);
      return { success: true, restored: {}, safetyBackup,
        message: `Database restored from ${safeFilename}` };
    }
    let restored: Record<string, number>;
    try {
      restored = await (this.prisma as any).$transaction(
        (tx: any) => writeSnapshot(tx, snapshot.data), LONG_TRANSACTION);
    } catch (err: any) {
      this.logger.error(`❌ Restore from ${safeFilename} failed: ${err.message}`);
      throw new BadRequestException(
        `Restore failed and nothing was changed. ${
          err.code === 'P2002'
            ? 'This database already has different records with the same numbers; restore into an empty database.'
            : String(err.message).split('\n').pop()
        }`);
    }
    const total = Object.values(restored).reduce((sum, n) => sum + n, 0);
    this.logger.log(`✅ Restored ${total} rows from: ${safeFilename}`);
    return { success: true, restored, safetyBackup,
      message: `Restored ${total} records from ${safeFilename}` };
  }

  /** All or nothing. A plain pg_dump only loads into an empty database. */
  private async _restorePgDump(backupPath: string, filename: string): Promise<void> {
    const psql = spawn(
      'psql',
      ['-v', 'ON_ERROR_STOP=1', '--single-transaction', process.env.DATABASE_URL!.trim()],
      { stdio: ['pipe', 'ignore', 'pipe'], shell: false },
    );
    let stderr = '';
    psql.stderr?.on('data', (c) => (stderr += c.toString()));
    const exited = new Promise<number>((resolve, reject) => {
      psql.once('error', reject);
      psql.once('close', (code) => resolve(code ?? 1));
    });
    const [, exit] = await Promise.allSettled([
      pipeline(fs.createReadStream(backupPath), zlib.createGunzip(), psql.stdin!),
      exited,
    ]);
    if (exit.status === 'rejected') {
      throw new BadRequestException(
        `psql could not run: ${exit.reason.message}. Install the PostgreSQL client tools.`);
    }
    if (exit.value !== 0) {
      this.logger.error(`❌ psql restore failed with code ${exit.value}: ${stderr}`);
      throw new BadRequestException(
        'Restore failed and nothing was changed. A .sql.gz backup can only be restored into an empty database.');
    }
    this.logger.log(`✅ Successfully restored database from: ${filename}`);
  }

  // ─── File Path Resolver for Admin Download ────────────────────
  getBackupFilePath(filename: string): string {
    const safeFilename = path.basename(filename);
    const fullPath = path.join(this.BACKUP_DIR, safeFilename);
    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException(`Backup file not found: ${safeFilename}`);
    }
    return fullPath;
  }

  // ─── Clean Old Backups (Keeps latest keepCount) ───────────────
  async cleanOldBackups(keepCount: number = 30): Promise<number> {
    if (!fs.existsSync(this.BACKUP_DIR)) return 0;

    const files = fs
      .readdirSync(this.BACKUP_DIR)
      .filter((f) => f.endsWith('.sql.gz') || f.endsWith('.json.gz'))
      .filter((f) => gzipContentSize(path.join(this.BACKUP_DIR, f)) > 0)
      .map((f) => ({
        name: f,
        fullPath: path.join(this.BACKUP_DIR, f),
        mtime: fs.statSync(path.join(this.BACKUP_DIR, f)).mtime,
      }))
      .sort((a, b) => b.mtime.getTime() - a.mtime.getTime());

    let deletedCount = 0;
    const toDelete = files.slice(keepCount);

    for (const item of toDelete) {
      try {
        fs.unlinkSync(item.fullPath);
        deletedCount++;
        this.logger.log(`🗑️ Old backup deleted: ${item.name}`);
      } catch (err: any) {
        this.logger.warn(`Failed to delete old backup file ${item.name}: ${err.message}`);
      }
    }

    return deletedCount;
  }

  // ─── Helpers: File Walker & DB Nullifier ──────────────────────
  private async _deleteOldFiles(subDir: string, days: number, now: Date): Promise<number> {
    const dir = path.join(this.UPLOAD_DIR, subDir);
    if (!fs.existsSync(dir)) return 0;

    const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    let deleted = 0;

    this._walkDir(dir, (filePath) => {
      try {
        const stat = fs.statSync(filePath);
        if (stat.mtime < cutoff) {
          fs.unlinkSync(filePath);
          deleted++;
        }
      } catch (err: any) {
        this.logger.warn(`Could not delete file ${filePath}: ${err.message}`);
      }
    });

    if (deleted > 0) {
      this.logger.log(`🗑️ ${subDir}: ${deleted} expired files deleted (retention: ${days} days)`);
    }
    return deleted;
  }

  /** Delete expired files directly under uploads/ (non-recursive). */
  private async _deleteOldRootFiles(days: number, now: Date): Promise<number> {
    if (!fs.existsSync(this.UPLOAD_DIR)) return 0;
    const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    let deleted = 0;
    for (const entry of fs.readdirSync(this.UPLOAD_DIR, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const full = path.join(this.UPLOAD_DIR, entry.name);
      try {
        if (fs.statSync(full).mtime < cutoff) { fs.unlinkSync(full); deleted++; }
      } catch (err: any) {
        this.logger.warn(`Could not delete file ${full}: ${err.message}`);
      }
    }
    return deleted;
  }

  private async _nullifyExpiredPaths(now: Date): Promise<{ photos: number; designs: number; documents: number }> {
    // Same windows as the file deleter (common/retention.ts). Paths
    // whose files were deleted are nullified too — a dangling
    // thumbnail/preview path is not a history preview, it is a 404.
    // (PhotoJob.originalImagePath is non-nullable in the schema, so
    // the 7d originals path cannot be nullified without a migration.)
    const processedCutoff = retentionCutoff('processed', now);
    const designCutoff = retentionCutoff('designs', now);
    const documentCutoff = retentionCutoff('documents', now);

    const photoResult = await this.prisma.photoJob.updateMany({
      where: {
        createdAt: { lt: processedCutoff },
        OR: [
          { processedImagePath: { not: null } },
          { sheetImagePath: { not: null } },
          { thumbnailPath: { not: null } },
        ],
      },
      data: {
        processedImagePath: null,
        sheetImagePath: null,
        thumbnailPath: null,
      },
    });

    const designResult = await this.prisma.designJob.updateMany({
      where: {
        createdAt: { lt: designCutoff },
        OR: [
          { printFilePath: { not: null } },
          { previewImagePath: { not: null } },
        ],
      },
      data: {
        printFilePath: null,
        previewImagePath: null,
      },
    });

    const docResult = await this.prisma.documentJob.updateMany({
      where: {
        createdAt: { lt: documentCutoff },
        OR: [
          { outputFilePath: { not: null } },
          { previewImagePath: { not: null } },
        ],
      },
      data: {
        outputFilePath: null,
        previewImagePath: null,
      },
    });

    // What the customer typed (names, parents, NID, birth date, address)
    // goes with the files. Tokens, dates and amounts stay.
    for (const [model, field, cutoff] of [
      ['designJob', 'designData', designCutoff],
      ['documentJob', 'docData', documentCutoff],
      ['templateJob', 'values', documentCutoff],
    ] as const) {
      await (this.prisma as any)[model]?.updateMany({
        where: { createdAt: { lt: cutoff }, NOT: { [field]: { equals: {} } } },
        data: { [field]: {} },
      }).catch((err: any) =>
        this.logger.error(`Could not erase old ${model} details: ${err.message}`));
    }

    // The customer's photo is frozen inside the page of a template order.
    await (this.prisma as any).$executeRaw?.(Prisma.sql`UPDATE "TemplateJob"
      SET "templateSnapshot" = "templateSnapshot" - 'body'
      WHERE "createdAt" < ${documentCutoff} AND jsonb_exists("templateSnapshot", 'body')`)
      .catch((err: any) =>
        this.logger.error(`Could not erase old template pages: ${err.message}`));

    // General-print order file paths expire with the originals window.
    await this.prisma.order.updateMany({
      where: {
        serviceType: 'GENERAL_PRINT',
        createdAt: { lt: retentionCutoff('originals', now) },
        filePath: { not: null },
      },
      data: { filePath: null },
    }).catch(() => null);
    // Template-job output/preview paths expire with the documents window.
    await (this.prisma as any).templateJob?.updateMany({
      where: {
        createdAt: { lt: documentCutoff },
        OR: [
          { outputFilePath: { not: null } },
          { previewImagePath: { not: null } },
        ],
      },
      data: { outputFilePath: null, previewImagePath: null },
    }).catch(() => null);

    return {
      photos: photoResult.count,
      designs: designResult.count,
      documents: docResult.count,
    };
  }

  private _walkDir(dir: string, callback: (path: string) => void) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        this._walkDir(full, callback);
      } else {
        callback(full);
      }
    }
  }
}
