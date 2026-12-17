export declare class StorageService {
    private readonly logger;
    private readonly uploadsDir;
    constructor();
    s3Configured(): boolean;
    private s3;
    private cleanKey;
    saveFile(relativeKey: string, buffer: Buffer, contentType?: string): Promise<string>;
    fileExists(relativeKey: string): boolean;
    localPath(relativeKey: string): string;
    getSignedUrl(relativeKey: string, ttlSeconds?: number): string;
    getFileUrl(relativeKey: string): string;
    private localSig;
    verifyLocalSig(key: string, exp: number, sig: string): boolean;
    private presign;
}
