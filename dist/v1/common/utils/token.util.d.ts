export type TokenPrefix = 'PH' | 'DS' | 'DC' | 'TP' | 'PR';
export declare const TOKEN_RANDOM_LENGTH = 8;
export declare function normalizeServiceToken(raw: unknown): string;
export declare const SERVICE_TOKEN_PATTERN: RegExp;
export declare function isServiceToken(raw: unknown): boolean;
export declare function generateServiceToken(prefix: TokenPrefix): string;
export declare function generateGuaranteedUniqueToken(prefix: TokenPrefix, checkExistenceFn: (token: string) => Promise<boolean>, maxRetries?: number): Promise<string>;
export declare const generateUniqueToken: typeof generateGuaranteedUniqueToken;
