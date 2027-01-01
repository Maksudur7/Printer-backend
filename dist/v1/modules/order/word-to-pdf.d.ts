export declare const MAX_WORD_BYTES: number;
export declare function findConverter(): string | null;
export declare function wordKind(bytes: Buffer): 'doc' | 'docx' | null;
export declare function warmUpWordConverter(): void;
export declare function wordToPdf(bytes: Buffer): Promise<Buffer>;
