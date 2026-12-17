export type TokenPrefix = 'PH' | 'DS' | 'DC' | 'PR';
export declare function generateServiceToken(prefix: TokenPrefix): string;
export declare function generateGuaranteedUniqueToken(prefix: TokenPrefix, checkExistenceFn: (token: string) => Promise<boolean>, maxRetries?: number): Promise<string>;
export declare const generateUniqueToken: typeof generateGuaranteedUniqueToken;
