import type { Response } from 'express';
import { BackupService } from './backup.service';
export declare class BackupController {
    private readonly backupService;
    constructor(backupService: BackupService);
    getStats(): Promise<{
        count: number;
        latest: import("./backup.service").BackupStatItem | null;
        files: import("./backup.service").BackupStatItem[];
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
    restoreBackup(filename: string): Promise<{
        success: boolean;
        message: string;
    }>;
    downloadBackup(filename: string, res: Response): Promise<void>;
    deleteBackup(filename: string): Promise<{
        success: boolean;
        message: string;
    }>;
}
