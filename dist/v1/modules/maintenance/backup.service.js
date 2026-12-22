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
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const child_process_1 = require("child_process");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const zlib = __importStar(require("zlib"));
const retention_1 = require("../../common/retention");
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
    async dumpDatabase() {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const dbUrl = process.env.DATABASE_URL?.trim();
        if (!dbUrl) {
            throw new Error('DATABASE_URL environment variable is not set');
        }
        try {
            const filename = `db_backup_${timestamp}.sql.gz`;
            const outputPath = path.join(this.BACKUP_DIR, filename);
            await this._dumpWithPgDump(dbUrl, outputPath);
            this.logger.log(`✅ pg_dump backup generated: ${outputPath}`);
            return outputPath;
        }
        catch (pgError) {
            this.logger.warn(`⚠️ pg_dump command not available or failed (${pgError.message}). Falling back to Prisma database snapshot...`);
            const filename = `db_backup_${timestamp}.json.gz`;
            const outputPath = path.join(this.BACKUP_DIR, filename);
            await this._dumpWithPrismaSnapshot(outputPath);
            this.logger.log(`✅ Prisma snapshot backup generated: ${outputPath}`);
            return outputPath;
        }
    }
    async _dumpWithPgDump(dbUrl, outputPath) {
        return new Promise((resolve, reject) => {
            const pgDumpProcess = (0, child_process_1.spawn)('pg_dump', [dbUrl], {
                stdio: ['ignore', 'pipe', 'pipe'],
                shell: false,
            });
            const gzipStream = zlib.createGzip({ level: 9 });
            const fileWriteStream = fs.createWriteStream(outputPath);
            let stderrOutput = '';
            pgDumpProcess.stderr.on('data', (chunk) => {
                stderrOutput += chunk.toString();
            });
            let settled = false;
            let fileFinished = false;
            let exitCode = null;
            const fail = (err) => {
                if (settled)
                    return;
                settled = true;
                try {
                    fs.unlinkSync(outputPath);
                }
                catch (_) { }
                reject(err);
            };
            const maybeResolve = () => {
                if (settled || !fileFinished || exitCode === null)
                    return;
                if (exitCode !== 0) {
                    fail(new Error(`pg_dump exited with code ${exitCode}: ${stderrOutput.slice(0, 2000)}`));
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
    async _dumpWithPrismaSnapshot(outputPath) {
        const [configs, kiosks, printers, users, customers, orders, payments, photoJobs, designJobs, documentJobs, reprintLogs, templateJobs, templates, printJobs,] = await Promise.all([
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
            this.prisma.templateJob?.findMany().catch(() => []) ?? [],
            this.prisma.template?.findMany().catch(() => []) ?? [],
            this.prisma.printJob?.findMany().catch(() => []) ?? [],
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
    async getBackupStats() {
        if (!fs.existsSync(this.BACKUP_DIR)) {
            return { count: 0, latest: null, files: [] };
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
            };
        })
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return {
            count: files.length,
            latest: files[0] || null,
            files,
        };
    }
    async restoreFromBackup(filename) {
        const safeFilename = path.basename(filename);
        const backupPath = path.join(this.BACKUP_DIR, safeFilename);
        if (!fs.existsSync(backupPath)) {
            throw new common_1.NotFoundException(`Backup file not found: ${safeFilename}`);
        }
        if (safeFilename.endsWith('.sql.gz')) {
            return this._restorePgDump(backupPath, safeFilename);
        }
        else if (safeFilename.endsWith('.json.gz')) {
            return this._restorePrismaSnapshot(backupPath, safeFilename);
        }
        else {
            throw new common_1.BadRequestException('Unsupported backup format. Must be .sql.gz or .json.gz');
        }
    }
    async _restorePgDump(backupPath, filename) {
        const dbUrl = process.env.DATABASE_URL?.trim();
        if (!dbUrl) {
            throw new Error('DATABASE_URL environment variable is not set');
        }
        return new Promise((resolve, reject) => {
            const readStream = fs.createReadStream(backupPath);
            const gunzipStream = zlib.createGunzip();
            const psqlProcess = (0, child_process_1.spawn)('psql', ['-v', 'ON_ERROR_STOP=1', dbUrl], {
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
                }
                else {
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
    async _restorePrismaSnapshot(backupPath, filename) {
        const buffer = fs.readFileSync(backupPath);
        const uncompressed = zlib.gunzipSync(buffer).toString('utf-8');
        const snapshot = JSON.parse(uncompressed);
        const { data } = snapshot;
        if (!data) {
            throw new common_1.BadRequestException('Invalid snapshot structure: missing data payload');
        }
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
        const notRestored = [
            'printers', 'orders', 'payments', 'photoJobs', 'designJobs',
            'documentJobs', 'reprintLogs', 'templateJobs', 'templates',
            'printJobs',
        ].filter((k) => Array.isArray(data[k]) && data[k].length);
        this.logger.warn(`Snapshot restore PARTIAL from ${filename}; not restored: ${notRestored.join(', ') || 'none'}`);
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