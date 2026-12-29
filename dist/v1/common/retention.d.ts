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
export declare function detailsErased(details: unknown, createdAt: Date | string, key: RetentionKey): boolean;
export declare const DETAILS_ERASED_MESSAGE = "\u09AA\u09C1\u09B0\u09A8\u09CB \u0995\u09BE\u099C: \u0986\u09AA\u09A8\u09BE\u09B0 \u09B2\u09C7\u0996\u09BE \u09A4\u09A5\u09CD\u09AF \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09BE \u09B9\u09AF\u09BC\u09C7\u099B\u09C7\u0964 \u09A8\u09A4\u09C1\u09A8 \u0995\u09B0\u09C7 \u0985\u09B0\u09CD\u09A1\u09BE\u09B0 \u09A6\u09BF\u09A8\u0964";
