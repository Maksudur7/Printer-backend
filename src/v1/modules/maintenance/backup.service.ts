import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { pipeline } from 'stream/promises';
import { retentionDays, retentionCutoff } from '../../common/retention';

export interface BackupStatItem {
  filename: string;
  sizeMb: string;
  sizeBytes: number;
  createdAt: Date;
  type: 'pg_dump' | 'snapshot';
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
  async dumpDatabase(): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dbUrl = process.env.DATABASE_URL?.trim();

    if (!dbUrl) {
      throw new Error('DATABASE_URL environment variable is not set');
    }

    // Try pg_dump first
    try {
      const filename = `db_backup_${timestamp}.sql.gz`;
      const outputPath = path.join(this.BACKUP_DIR, filename);
      await this._dumpWithPgDump(dbUrl, outputPath);
      this.logger.log(`✅ pg_dump backup generated: ${outputPath}`);
      return outputPath;
    } catch (pgError: any) {
      this.logger.warn(
        `⚠️ pg_dump command not available or failed (${pgError.message}). Falling back to Prisma database snapshot...`,
      );
      const filename = `db_backup_${timestamp}.json.gz`;
      const outputPath = path.join(this.BACKUP_DIR, filename);
      await this._dumpWithPrismaSnapshot(outputPath);
      this.logger.log(`✅ Prisma snapshot backup generated: ${outputPath}`);
      return outputPath;
    }
  }

  private async _dumpWithPgDump(dbUrl: string, outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const pgDumpProcess = spawn('pg_dump', [dbUrl], {
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false,
      });

      const gzipStream = zlib.createGzip({ level: 9 });
      const fileWriteStream = fs.createWriteStream(outputPath);

      let stderrOutput = '';
      pgDumpProcess.stderr.on('data', (chunk) => {
        stderrOutput += chunk.toString();
      });

      // Resolve only when BOTH the file is flushed AND pg_dump exited
      // 0. Previously 'finish' could resolve first, reporting a
      // successful backup for a failed/partial dump (which the close
      // handler then deleted).
      let settled = false;
      let fileFinished = false;
      let exitCode: number | null = null;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        try { fs.unlinkSync(outputPath); } catch (_) {}
        reject(err);
      };
      const maybeResolve = () => {
        if (settled || !fileFinished || exitCode === null) return;
        if (exitCode !== 0) {
          fail(new Error(
            `pg_dump exited with code ${exitCode}: ${stderrOutput.slice(0, 2000)}`));
          return;
        }
        settled = true;
        resolve();
      };
      pgDumpProcess.on('error', fail);
      pgDumpProcess.stdout.pipe(gzipStream).pipe(fileWriteStream);
      fileWriteStream.on('finish', () => { fileFinished = true; maybeResolve(); });
      fileWriteStream.on('error', fail);
      pgDumpProcess.on('close', (code) => { exitCode = code ?? 1; maybeResolve(); });
    });
  }

  private async _dumpWithPrismaSnapshot(outputPath: string): Promise<void> {
    const [
      configs,
      kiosks,
      printers,
      users,
      customers,
      orders,
      payments,
      photoJobs,
      designJobs,
      documentJobs,
      reprintLogs,
      templateJobs,
      templates,
      printJobs,
    ] = await Promise.all([
      this.prisma.config.findMany(),
      this.prisma.kiosk.findMany(),
      this.prisma.printer.findMany(),
      this.prisma.user.findMany(),
      this.prisma.customer.findMany(),
      this.prisma.order.findMany(),
      this.prisma.payment.findMany(),
      this.prisma.photoJob.findMany(),
      this.prisma.designJob.findMany(),
      this.prisma.documentJob.findMany(),
      this.prisma.reprintLog.findMany(),
      (this.prisma as any).templateJob?.findMany().catch(() => []) ?? [],
      (this.prisma as any).template?.findMany().catch(() => []) ?? [],
      (this.prisma as any).printJob?.findMany().catch(() => []) ?? [],
    ]);

    const snapshot = {
      meta: {
        exportedAt: new Date().toISOString(),
        version: '1.0',
        counts: {
          configs: configs.length,
          kiosks: kiosks.length,
          printers: printers.length,
          users: users.length,
          customers: customers.length,
          orders: orders.length,
          payments: payments.length,
          photoJobs: photoJobs.length,
          designJobs: designJobs.length,
          documentJobs: documentJobs.length,
          reprintLogs: reprintLogs.length,
          templateJobs: templateJobs.length,
          templates: templates.length,
          printJobs: printJobs.length,
        },
      },
      data: {
        configs,
        kiosks,
        printers,
        users,
        customers,
        orders,
        payments,
        photoJobs,
        designJobs,
        documentJobs,
        reprintLogs,
        templateJobs,
        templates,
        printJobs,
      },
    };

    const jsonString = JSON.stringify(snapshot);
    const compressedBuffer = zlib.gzipSync(Buffer.from(jsonString, 'utf-8'), { level: 9 });
    fs.writeFileSync(outputPath, compressedBuffer);
  }

  // ─── Backup Stats (Admin Dashboard) ──────────────────────────
  async getBackupStats(): Promise<{
    count: number;
    latest: BackupStatItem | null;
    files: BackupStatItem[];
  }> {
    if (!fs.existsSync(this.BACKUP_DIR)) {
      return { count: 0, latest: null, files: [] };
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
        };
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return {
      count: files.length,
      latest: files[0] || null,
      files,
    };
  }

  // ─── Restore (Admin Triggered) ───────────────────────────────
  async restoreFromBackup(filename: string): Promise<{ success: boolean; message: string }> {
    const safeFilename = path.basename(filename);
    const backupPath = path.join(this.BACKUP_DIR, safeFilename);

    if (!fs.existsSync(backupPath)) {
      throw new NotFoundException(`Backup file not found: ${safeFilename}`);
    }

    if (safeFilename.endsWith('.sql.gz')) {
      return this._restorePgDump(backupPath, safeFilename);
    } else if (safeFilename.endsWith('.json.gz')) {
      return this._restorePrismaSnapshot(backupPath, safeFilename);
    } else {
      throw new BadRequestException('Unsupported backup format. Must be .sql.gz or .json.gz');
    }
  }

  private async _restorePgDump(backupPath: string, filename: string): Promise<{ success: boolean; message: string }> {
    const dbUrl = process.env.DATABASE_URL?.trim();
    if (!dbUrl) {
      throw new Error('DATABASE_URL environment variable is not set');
    }

    return new Promise((resolve, reject) => {
      const readStream = fs.createReadStream(backupPath);
      const gunzipStream = zlib.createGunzip();

      const psqlProcess = spawn('psql', ['-v', 'ON_ERROR_STOP=1', dbUrl], {
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
      });

      let stderrOutput = '';
      psqlProcess.stderr.on('data', (c) => (stderrOutput += c.toString()));

      readStream.pipe(gunzipStream).pipe(psqlProcess.stdin);

      psqlProcess.on('close', (code) => {
        if (code === 0) {
          this.logger.log(`✅ Successfully restored database from: ${filename}`);
          resolve({ success: true, message: `Database restored from ${filename}` });
        } else {
          this.logger.error(`❌ psql restore failed with code ${code}: ${stderrOutput}`);
          reject(new Error(`psql restore failed (code ${code}): ${stderrOutput}`));
        }
      });

      psqlProcess.on('error', (err) => {
        this.logger.error(`❌ psql process spawn failed: ${err.message}`);
        reject(new Error(`psql execution failed: ${err.message}. Ensure psql is installed.`));
      });
    });
  }

  private async _restorePrismaSnapshot(backupPath: string, filename: string): Promise<{
    success: boolean;
    partial: boolean;
    restored: string[];
    notRestored: string[];
    message: string;
  }> {
    const buffer = fs.readFileSync(backupPath);
    const uncompressed = zlib.gunzipSync(buffer).toString('utf-8');
    const snapshot = JSON.parse(uncompressed);

    const { data } = snapshot;
    if (!data) {
      throw new BadRequestException('Invalid snapshot structure: missing data payload');
    }

    // Restore sequentially inside a transaction
    await this.prisma.$transaction(async (tx) => {
      if (Array.isArray(data.configs) && data.configs.length) {
        for (const item of data.configs) {
          await tx.config.upsert({
            where: { id: item.id },
            update: item,
            create: item,
          });
        }
      }

      if (Array.isArray(data.kiosks) && data.kiosks.length) {
        for (const item of data.kiosks) {
          const { printers, orders, photoJobs, designJobs, documentJobs, reprintLogs, ...rest } = item;
          await tx.kiosk.upsert({
            where: { deviceId: item.deviceId },
            update: rest,
            create: rest,
          });
        }
      }

      if (Array.isArray(data.customers) && data.customers.length) {
        for (const item of data.customers) {
          const { orders, photoJobs, designJobs, documentJobs, ...rest } = item;
          await tx.customer.upsert({
            where: { phone: item.phone },
            update: rest,
            create: rest,
          });
        }
      }

      if (Array.isArray(data.users) && data.users.length) {
        for (const item of data.users) {
          await tx.user.upsert({
            where: { email: item.email },
            update: item,
            create: item,
          });
        }
      }
    });

    // Honest partial restore: only config/kiosks/customers/users are
    // upserted above. Orders/payments/jobs in the snapshot are NOT
    // restored (FK-ordered restore not implemented) — never claim a
    // full restore. Use the pg_dump (.sql.gz) path for full recovery.
    const notRestored = [
      'printers', 'orders', 'payments', 'photoJobs', 'designJobs',
      'documentJobs', 'reprintLogs', 'templateJobs', 'templates',
      'printJobs',
    ].filter((k) => Array.isArray(data[k]) && data[k].length);
    this.logger.warn(
      `Snapshot restore PARTIAL from ${filename}; not restored: ${notRestored.join(', ') || 'none'}`);
    return {
      success: notRestored.length === 0,
      partial: notRestored.length > 0,
      restored: ['configs', 'kiosks', 'customers', 'users'],
      notRestored,
      message: notRestored.length
        ? `PARTIAL restore from ${filename}: config/kiosks/customers/users only; ` +
          `${notRestored.join(', ')} were NOT restored. Use a pg_dump backup for full recovery.`
        : `Database snapshot restored from ${filename}`,
    };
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
