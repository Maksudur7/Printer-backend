import { PrismaService } from '../../shared/prisma/prisma.service';
export interface BackupStatItem {
    filename: string;
    sizeMb: string;
    sizeBytes: number;
    createdAt: Date;
    type: 'pg_dump' | 'snapshot';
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
    dumpDatabase(): Promise<string>;
    private _dumpWithPgDump;
    private _dumpWithPrismaSnapshot;
    getBackupStats(): Promise<{
        count: number;
        latest: BackupStatItem | null;
        files: BackupStatItem[];
    }>;
    restoreFromBackup(filename: string): Promise<{
        success: boolean;
        message: string;
    }>;
    private _restorePgDump;
    private _restorePrismaSnapshot;
    getBackupFilePath(filename: string): string;
    cleanOldBackups(keepCount?: number): Promise<number>;
    private _deleteOldFiles;
    private _deleteOldRootFiles;
    private _nullifyExpiredPaths;
    private _walkDir;
}
