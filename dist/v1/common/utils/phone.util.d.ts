export declare function convertBanglaDigitsToEnglish(input: string): string;
export declare function normalizeBdPhoneNumber(rawPhone: string): string;
export declare function maskPhoneNumber(phone: string): string;
export declare function hashCustomerPin(rawPin: string): Promise<string>;
export declare function verifyCustomerPin(rawPin: string, hash: string): Promise<boolean>;
export declare function tryNormalizeBdPhoneNumber(raw: unknown): string | null;
export declare function isBdPhone(raw: unknown): boolean;
export declare const BD_PHONE_PATTERN: RegExp;
export declare function transformBdPhone({ value }: {
    value: unknown;
}): unknown;
export declare function normalizePin(raw: unknown): string;
export declare function transformPin({ value }: {
    value: unknown;
}): unknown;
