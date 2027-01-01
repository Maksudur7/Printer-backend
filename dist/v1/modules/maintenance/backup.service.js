"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var BackupService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BackupService = void 0;
const common_1 = require("@nestjs/common");
const schedule_1 = require("@nestjs/schedule");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const child_process_1 = require("child_process");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const zlib = __importStar(require("zlib"));
const promises_1 = require("stream/promises");
const retention_1 = require("../../common/retention");
const snapshot_1 = require("./snapshot");
const FAILURE_FILE = 'last-failure.json';
const LONG_TRANSACTION = { timeout: 10 * 60_000, maxWait: 30_000 };
function gzipContentSize(file) {
    const size = fs.statSync(file).size;
    if (size < 20)
        return 0;
    const trailer = Buffer.alloc(4);
    const fd = fs.openSync(file, 'r');
    try {
        fs.readSync(fd, trailer, 0, 4, size - 4);
    }
    finally {
        fs.closeSync(fd);
    }
    return trailer.readUInt32LE(0);
}
let BackupService = BackupService_1 = class BackupService {
    prisma;
    logger = new common_1.Logger(BackupService_1.name);
    BACKUP_DIR;
    UPLOAD_DIR;
    constructor(prisma) {
        this.prisma = prisma;
        this.BACKUP_DIR = process.env.BACKUP_DIR || path.resolve(process.cwd(), 'backups');
        if (!fs.existsSync(this.BACKUP_DIR)) {
            fs.mkdirSync(this.BACKUP_DIR, { recursive: true });
        }
        const localUploads = path.resolve(process.cwd(), 'uploads');
        const parentUploads = path.resolve(process.cwd(), '..', 'uploads');
        if (fs.existsSync(localUploads)) {
            this.UPLOAD_DIR = localUploads;
        }
        else if (fs.existsSync(parentUploads)) {
            this.UPLOAD_DIR = parentUploads;
        }
        else {
            this.UPLOAD_DIR = localUploads;
            fs.mkdirSync(this.UPLOAD_DIR, { recursive: true });
        }
        this.logger.log(`💾 BackupService initialized.`);
        this.logger.log(`📁 Backup storage directory: ${this.BACKUP_DIR}`);
        this.logger.log(`📁 Upload storage directory: ${this.UPLOAD_DIR}`);
    }
    async runNightlyBackup() {
        this.logger.log('🔄 [CRON 02:00] Nightly database backup starting...');
        try {
            const dumpPath = await this.dumpDatabase();
            await this.cleanOldBackups((0, retention_1.retentionDays)('backups'));
            this.logger.log(`✅ Nightly DB backup completed successfully: ${dumpPath}`);
            return dumpPath;
        }
        catch (err) {
            this.logger.error(`❌ Nightly DB backup failed: ${err.message}`, err.stack);
            throw err;
        }
    }
    async runFileCleanup() {
        this.logger.log('🧹 [CRON 03:00] File retention cleanup starting...');
        const now = new Date();
        const deletedFiles = {};
        deletedFiles['photos/originals'] = await this._deleteOldFiles('photos/originals', (0, retention_1.retentionDays)('originals'), now);
        deletedFiles['photos/staging'] = await this._deleteOldFiles('staging', (0, retention_1.retentionDays)('staging'), now);
        deletedFiles['photos/processed'] = await this._deleteOldFiles('photos/processed', (0, retention_1.retentionDays)('processed'), now);
        deletedFiles['photos/sheets'] = await this._deleteOldFiles('photos/sheets', (0, retention_1.retentionDays)('processed'), now);
        deletedFiles['designs/print'] = await this._deleteOldFiles('designs/print', (0, retention_1.retentionDays)('designs'), now);
        deletedFiles['designs/print-files'] = await this._deleteOldFiles('designs/print-files', (0, retention_1.retentionDays)('designs'), now);
        deletedFiles['designs/preview'] = await this._deleteOldFiles('designs/preview', (0, retention_1.retentionDays)('designs'), now);
        deletedFiles['documents'] = await this._deleteOldFiles('documents', (0, retention_1.retentionDays)('documents'), now);
        deletedFiles['documents/output'] = await this._deleteOldFiles('documents/output', (0, retention_1.retentionDays)('documents'), now);
        deletedFiles['documents/preview'] = await this._deleteOldFiles('documents/preview', (0, retention_1.retentionDays)('documents'), now);
        deletedFiles['photos/thumbnails'] = await this._deleteOldFiles('photos/thumbnails', (0, retention_1.retentionDays)('processed'), now);
        deletedFiles['templates/output'] = await this._deleteOldFiles('templates/output', (0, retention_1.retentionDays)('documents'), now);
        deletedFiles['templates/preview'] = await this._deleteOldFiles('templates/preview', (0, retention_1.retentionDays)('documents'), now);
        deletedFiles['templates/photos'] = await this._deleteOldFiles('templates/photos', (0, retention_1.retentionDays)('originals'), now);
        deletedFiles['uploads-root'] = await this._deleteOldRootFiles((0, retention_1.retentionDays)('originals'), now);
        const updatedRecords = await this._nullifyExpiredPaths(now);
        const totalDeletedFiles = Object.values(deletedFiles).reduce((sum, n) => sum + n, 0);
        this.logger.log(`✅ File retention cleanup completed: ${totalDeletedFiles} files deleted across directories. ` +
            `Updated DB paths: ${updatedRecords.photos} photos, ${updatedRecords.designs} designs, ${updatedRecords.documents} documents.`);
        return {
            deletedFiles,
            totalDeletedFiles,
            updatedRecords,
        };
    }
    async dumpDatabase(label = '') {
        const failureFile = path.join(this.BACKUP_DIR, FAILURE_FILE);
        try {
            const file = await this._dump(label);
            fs.rmSync(failureFile, { force: true });
            return file;
        }
        catch (err) {
            fs.writeFileSync(failureFile, JSON.stringify({
                at: new Date().toISOString(), message: String(err.message).slice(0, 500),
            }));
            throw err;
        }
    }
    async _dump(label) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-') + label;
        const dbUrl = process.env.DATABASE_URL?.trim();
        if (!dbUrl) {
            throw new Error('DATABASE_URL environment variable is not set');
        }
        try {
            const outputPath = path.join(this.BACKUP_DIR, `db_backup_${timestamp}.sql.gz`);
            await this._dumpWithPgDump(dbUrl, outputPath);
            this.logger.log(`✅ pg_dump backup generated: ${outputPath}`);
            return outputPath;
        }
        catch (pgError) {
            this.logger.warn(`⚠️ pg_dump command not available or failed (${pgError.message}). Falling back to Prisma database snapshot...`);
            const outputPath = path.join(this.BACKUP_DIR, `db_backup_${timestamp}.json.gz`);
            await this._dumpWithPrismaSnapshot(outputPath);
            this.logger.log(`✅ Prisma snapshot backup generated: ${outputPath}`);
            return outputPath;
        }
    }
    async _dumpWithPgDump(dbUrl, outputPath) {
        const partial = `${outputPath}.partial`;
        const child = (0, child_process_1.spawn)('pg_dump', [dbUrl], {
            stdio: ['ignore', 'pipe', 'pipe'],
            shell: false,
        });
        let stderr = '';
        child.stderr?.on('data', (chunk) => (stderr += chunk.toString()));
        const exited = new Promise((resolve, reject) => {
            child.once('error', reject);
            child.once('close', (code) => resolve(code ?? 1));
        });
        const [written, exit] = await Promise.allSettled([
            (0, promises_1.pipeline)(child.stdout, zlib.createGzip({ level: 9 }), fs.createWriteStream(partial)),
            exited,
        ]);
        try {
            if (exit.status === 'rejected')
                throw exit.reason;
            if (exit.value !== 0) {
                throw new Error(`pg_dump exited with code ${exit.value}: ${stderr.slice(0, 2000)}`);
            }
            if (written.status === 'rejected')
                throw written.reason;
            if (!gzipContentSize(partial))
                throw new Error('pg_dump produced an empty file');
            fs.renameSync(partial, outputPath);
        }
        finally {
            fs.rmSync(partial, { force: true });
        }
    }
    async _dumpWithPrismaSnapshot(outputPath) {
        const snapshot = await this.prisma.$transaction((tx) => (0, snapshot_1.readSnapshot)(tx), { ...LONG_TRANSACTION, isolationLevel: 'RepeatableRead' });
        const partial = `${outputPath}.partial`;
        try {
            fs.writeFileSync(partial, zlib.gzipSync(Buffer.from(JSON.stringify(snapshot), 'utf-8'), { level: 9 }));
            this._readSnapshotFile(partial);
            fs.renameSync(partial, outputPath);
        }
        finally {
            fs.rmSync(partial, { force: true });
        }
    }
    _readSnapshotFile(file) {
        let snapshot;
        try {
            snapshot = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf-8'));
        }
        catch {
            throw new common_1.BadRequestException('Backup file is damaged and cannot be read');
        }
        if (!snapshot?.data) {
            throw new common_1.BadRequestException('Invalid snapshot structure: missing data payload');
        }
        return snapshot;
    }
    async getBackupStats() {
        if (!fs.existsSync(this.BACKUP_DIR)) {
            return { count: 0, latest: null, files: [], lastFailure: null };
        }
        const files = fs
            .readdirSync(this.BACKUP_DIR)
            .filter((f) => f.endsWith('.sql.gz') || f.endsWith('.json.gz'))
            .map((f) => {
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
        let lastFailure = null;
        try {
            lastFailure = JSON.parse(fs.readFileSync(path.join(this.BACKUP_DIR, FAILURE_FILE), 'utf-8'));
        }
        catch {
        }
        return {
            count: files.length,
            latest: files.find((f) => f.usable) || null,
            files,
            lastFailure,
        };
    }
    async restoreFromBackup(filename) {
        const safeFilename = path.basename(filename);
        const backupPath = path.join(this.BACKUP_DIR, safeFilename);
        if (!fs.existsSync(backupPath)) {
            throw new common_1.NotFoundException(`Backup file not found: ${safeFilename}`);
        }
        const isSql = safeFilename.endsWith('.sql.gz');
        if (!isSql && !safeFilename.endsWith('.json.gz')) {
            throw new common_1.BadRequestException('Unsupported backup format. Must be .sql.gz or .json.gz');
        }
        if (!gzipContentSize(backupPath)) {
            throw new common_1.BadRequestException(`${safeFilename} is empty; nothing to restore`);
        }
        const snapshot = isSql ? null : this._readSnapshotFile(backupPath);
        const safetyBackup = path.basename(await this.dumpDatabase('_before-restore'));
        if (!snapshot) {
            await this._restorePgDump(backupPath, safeFilename);
            return { success: true, restored: {}, safetyBackup,
                message: `Database restored from ${safeFilename}` };
        }
        let restored;
        try {
            restored = await this.prisma.$transaction((tx) => (0, snapshot_1.writeSnapshot)(tx, snapshot.data), LONG_TRANSACTION);
        }
        catch (err) {
            this.logger.error(`❌ Restore from ${safeFilename} failed: ${err.message}`);
            throw new common_1.BadRequestException(`Restore failed and nothing was changed. ${err.code === 'P2002'
                ? 'This database already has different records with the same numbers; restore into an empty database.'
                : String(err.message).split('\n').pop()}`);
        }
        const total = Object.values(restored).reduce((sum, n) => sum + n, 0);
        this.logger.log(`✅ Restored ${total} rows from: ${safeFilename}`);
        return { success: true, restored, safetyBackup,
            message: `Restored ${total} records from ${safeFilename}` };
    }
    async _restorePgDump(backupPath, filename) {
        const psql = (0, child_process_1.spawn)('psql', ['-v', 'ON_ERROR_STOP=1', '--single-transaction', process.env.DATABASE_URL.trim()], { stdio: ['pipe', 'ignore', 'pipe'], shell: false });
        let stderr = '';
        psql.stderr?.on('data', (c) => (stderr += c.toString()));
        const exited = new Promise((resolve, reject) => {
            psql.once('error', reject);
            psql.once('close', (code) => resolve(code ?? 1));
        });
        const [, exit] = await Promise.allSettled([
            (0, promises_1.pipeline)(fs.createReadStream(backupPath), zlib.createGunzip(), psql.stdin),
            exited,
        ]);
        if (exit.status === 'rejected') {
            throw new common_1.BadRequestException(`psql could not run: ${exit.reason.message}. Install the PostgreSQL client tools.`);
        }
        if (exit.value !== 0) {
            this.logger.error(`❌ psql restore failed with code ${exit.value}: ${stderr}`);
            throw new common_1.BadRequestException('Restore failed and nothing was changed. A .sql.gz backup can only be restored into an empty database.');
        }
        this.logger.log(`✅ Successfully restored database from: ${filename}`);
    }
    getBackupFilePath(filename) {
        const safeFilename = path.basename(filename);
        const fullPath = path.join(this.BACKUP_DIR, safeFilename);
        if (!fs.existsSync(fullPath)) {
            throw new common_1.NotFoundException(`Backup file not found: ${safeFilename}`);
        }
        return fullPath;
    }
    async cleanOldBackups(keepCount = 30) {
        if (!fs.existsSync(this.BACKUP_DIR))
            return 0;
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
            }
            catch (err) {
                this.logger.warn(`Failed to delete old backup file ${item.name}: ${err.message}`);
            }
        }
        return deletedCount;
    }
    async _deleteOldFiles(subDir, days, now) {
        const dir = path.join(this.UPLOAD_DIR, subDir);
        if (!fs.existsSync(dir))
            return 0;
        const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
        let deleted = 0;
        this._walkDir(dir, (filePath) => {
            try {
                const stat = fs.statSync(filePath);
                if (stat.mtime < cutoff) {
                    fs.unlinkSync(filePath);
                    deleted++;
                }
            }
            catch (err) {
                this.logger.warn(`Could not delete file ${filePath}: ${err.message}`);
            }
        });
        if (deleted > 0) {
            this.logger.log(`🗑️ ${subDir}: ${deleted} expired files deleted (retention: ${days} days)`);
        }
        return deleted;
    }
    async _deleteOldRootFiles(days, now) {
        if (!fs.existsSync(this.UPLOAD_DIR))
            return 0;
        const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
        let deleted = 0;
        for (const entry of fs.readdirSync(this.UPLOAD_DIR, { withFileTypes: true })) {
            if (!entry.isFile())
                continue;
            const full = path.join(this.UPLOAD_DIR, entry.name);
            try {
                if (fs.statSync(full).mtime < cutoff) {
                    fs.unlinkSync(full);
                    deleted++;
                }
            }
            catch (err) {
                this.logger.warn(`Could not delete file ${full}: ${err.message}`);
            }
        }
        return deleted;
    }
    async _nullifyExpiredPaths(now) {
        const processedCutoff = (0, retention_1.retentionCutoff)('processed', now);
        const designCutoff = (0, retention_1.retentionCutoff)('designs', now);
        const documentCutoff = (0, retention_1.retentionCutoff)('documents', now);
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
        for (const [model, field, cutoff] of [
            ['designJob', 'designData', designCutoff],
            ['documentJob', 'docData', documentCutoff],
            ['templateJob', 'values', documentCutoff],
        ]) {
            await this.prisma[model]?.updateMany({
                where: { createdAt: { lt: cutoff }, NOT: { [field]: { equals: {} } } },
                data: { [field]: {} },
            }).catch((err) => this.logger.error(`Could not erase old ${model} details: ${err.message}`));
        }
        await this.prisma.$executeRaw?.(client_1.Prisma.sql `UPDATE "TemplateJob"
      SET "templateSnapshot" = "templateSnapshot" - 'body'
      WHERE "createdAt" < ${documentCutoff} AND jsonb_exists("templateSnapshot", 'body')`)
            .catch((err) => this.logger.error(`Could not erase old template pages: ${err.message}`));
        await this.prisma.order.updateMany({
            where: {
                serviceType: 'GENERAL_PRINT',
                createdAt: { lt: (0, retention_1.retentionCutoff)('originals', now) },
                filePath: { not: null },
            },
            data: { filePath: null },
        }).catch(() => null);
        await this.prisma.templateJob?.updateMany({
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
    _walkDir(dir, callback) {
        if (!fs.existsSync(dir))
            return;
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                this._walkDir(full, callback);
            }
            else {
                callback(full);
            }
        }
    }
};
exports.BackupService = BackupService;
__decorate([
    (0, schedule_1.Cron)('0 2 * * *'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BackupService.prototype, "runNightlyBackup", null);
__decorate([
    (0, schedule_1.Cron)('0 3 * * *'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BackupService.prototype, "runFileCleanup", null);
exports.BackupService = BackupService = BackupService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], BackupService);
//# sourceMappingURL=backup.service.js.map