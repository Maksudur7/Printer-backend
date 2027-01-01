export declare class StorageService {
    private readonly logger;
    private readonly uploadsDir;
    constructor();
    s3Configured(): boolean;
    private s3;
    private cleanKey;
    saveFile(relativeKey: string, buffer: Buffer, contentType?: string): Promise<string>;
    readFile(relativeKey: string): Promise<Buffer>;
    deleteFile(relativeKey: string): Promise<void>;
    fileExists(relativeKey: string): boolean;
    localPath(relativeKey: string): string;
    getSignedUrl(relativeKey: string, ttlSeconds?: number, scopeKioskId?: string | null): string;
    getFileUrl(relativeKey: string): string;
    private localSig;
    verifyLocalSig(key: string, exp: number, sig: string, scope?: string | null): boolean;
    private presign;
}
