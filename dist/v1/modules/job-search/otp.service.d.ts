export declare class OtpService {
    private readonly logger;
    private store;
    private secret;
    private hash;
    requestOtp(phone: string): Promise<{
        success: boolean;
        message: string;
        devCode?: undefined;
    } | {
        success: boolean;
        message: string;
        devCode: string;
    }>;
    verifyOtp(phone: string, code: string): string;
    issueToken(phone: string): string;
    verifyToken(token?: string): string | null;
}
