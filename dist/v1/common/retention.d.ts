export declare const RETENTION_DEFAULT_DAYS: {
    readonly staging: 1;
    readonly originals: 7;
    readonly processed: 30;
    readonly designs: 90;
    readonly documents: 90;
    readonly backups: 30;
};
export type RetentionKey = keyof typeof RETENTION_DEFAULT_DAYS;
export declare function retentionDays(key: RetentionKey, env?: NodeJS.ProcessEnv): number;
export declare function retentionPolicy(env?: NodeJS.ProcessEnv): {
    unit: string;
    stagingDays: number;
    originalsDays: number;
    processedDays: number;
    sheetsDays: number;
    thumbnailsDays: number;
    designsDays: number;
    documentsDays: number;
    backupsDays: number;
};
export declare function retentionCutoff(key: RetentionKey, now?: Date, env?: NodeJS.ProcessEnv): Date;
