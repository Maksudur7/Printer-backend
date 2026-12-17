export declare function convertBanglaDigitsToEnglish(input: string): string;
export declare function normalizeBdPhoneNumber(rawPhone: string): string;
export declare function maskPhoneNumber(phone: string): string;
export declare function hashCustomerPin(rawPin: string): Promise<string>;
export declare function verifyCustomerPin(rawPin: string, hash: string): Promise<boolean>;
