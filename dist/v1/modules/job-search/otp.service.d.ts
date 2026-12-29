import { PrismaService } from '../../shared/prisma/prisma.service';
export declare class OtpService {
    private readonly prisma?;
    private readonly logger;
    private memory;
    constructor(prisma?: PrismaService | undefined);
    private get rows();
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
    verifyOtp(phone: string, code: string): Promise<string>;
    issueToken(phone: string): string;
    verifyToken(token?: string): string | null;
}
