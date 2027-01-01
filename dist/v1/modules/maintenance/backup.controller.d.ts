import type { Response } from 'express';
import { BackupService } from './backup.service';
import { AuditService } from '../../common/audit.service';
export declare class BackupController {
    private readonly backupService;
    private readonly audit;
    constructor(backupService: BackupService, audit: AuditService);
    private record;
    getStats(req: any): Promise<{
        count: number;
        latest: import("./backup.service").BackupStatItem | null;
        files: import("./backup.service").BackupStatItem[];
        lastFailure: {
            at: string;
            message: string;
        } | null;
    }>;
    triggerBackup(): Promise<{
        success: boolean;
        message: string;
        path: string;
        latest: import("./backup.service").BackupStatItem | null;
    }>;
    triggerCleanup(): Promise<{
        deletedFiles: Record<string, number>;
        totalDeletedFiles: number;
        updatedRecords: {
            photos: number;
            designs: number;
            documents: number;
        };
        success: boolean;
        message: string;
    }>;
    restoreBackup(filename: string): Promise<import("./backup.service").RestoreResult>;
    downloadBackup(filename: string, res: Response, req: any): Promise<void>;
    deleteBackup(filename: string): Promise<{
        success: boolean;
        message: string;
    }>;
}
