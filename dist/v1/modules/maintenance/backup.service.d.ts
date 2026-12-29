import { PrismaService } from '../../shared/prisma/prisma.service';
export interface BackupStatItem {
    filename: string;
    sizeMb: string;
    sizeBytes: number;
    createdAt: Date;
    type: 'pg_dump' | 'snapshot';
    usable: boolean;
}
export interface RestoreResult {
    success: boolean;
    message: string;
    restored: Record<string, number>;
    safetyBackup: string | null;
}
export declare class BackupService {
    private readonly prisma;
    private readonly logger;
    private readonly BACKUP_DIR;
    private readonly UPLOAD_DIR;
    constructor(prisma: PrismaService);
    runNightlyBackup(): Promise<string>;
    runFileCleanup(): Promise<{
        deletedFiles: Record<string, number>;
        totalDeletedFiles: number;
        updatedRecords: {
            photos: number;
            designs: number;
            documents: number;
        };
    }>;
    dumpDatabase(label?: string): Promise<string>;
    private _dump;
    private _dumpWithPgDump;
    private _dumpWithPrismaSnapshot;
    private _readSnapshotFile;
    getBackupStats(): Promise<{
        count: number;
        latest: BackupStatItem | null;
        files: BackupStatItem[];
        lastFailure: {
            at: string;
            message: string;
        } | null;
    }>;
    restoreFromBackup(filename: string): Promise<RestoreResult>;
    private _restorePgDump;
    getBackupFilePath(filename: string): string;
    cleanOldBackups(keepCount?: number): Promise<number>;
    private _deleteOldFiles;
    private _deleteOldRootFiles;
    private _nullifyExpiredPaths;
    private _walkDir;
}
