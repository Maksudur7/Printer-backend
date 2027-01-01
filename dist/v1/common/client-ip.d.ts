export declare function trustProxySetting(raw?: string): false | number | string;
export declare const DEFAULT_AI_RATE_PER_MINUTE = 30;
export declare function aiRatePerMinute(env?: NodeJS.ProcessEnv): number;
export declare const CUSTOMER_STEP: {
    default: {
        limit: number;
        ttl: number;
    };
};
export declare const DEFAULT_RATE_PER_MINUTE = 600;
export declare function ratePerMinute(env?: NodeJS.ProcessEnv): number;
