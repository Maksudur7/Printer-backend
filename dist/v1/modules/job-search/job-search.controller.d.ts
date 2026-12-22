import { JobSearchService } from './job-search.service';
import { OtpService } from './otp.service';
import { ReprintUnifiedDto } from './dto/reprint-unified.dto';
export declare class JobSearchController {
    private readonly jobSearchService;
    private readonly otp;
    constructor(jobSearchService: JobSearchService, otp: OtpService);
    search(query: string, pin?: string, token?: string, pinHeader?: string): Promise<{
        type: string;
        serviceType: string;
        job: any;
        token?: undefined;
        customer?: undefined;
    } | {
        type: string;
        customer: any;
    }>;
    searchPost(body: {
        q?: string;
        query?: string;
        pin?: string;
    }, token?: string, pinHeader?: string): Promise<{
        type: string;
        serviceType: string;
        job: any;
        token?: undefined;
        customer?: undefined;
    } | {
        type: string;
        customer: any;
    }>;
    requestOtp(body: {
        phone: string;
    }): Promise<{
        success: boolean;
        message: string;
        devCode?: undefined;
    } | {
        success: boolean;
        message: string;
        devCode: string;
    }>;
    verifyOtp(body: {
        phone: string;
        code: string;
    }): Promise<{
        success: boolean;
        searchToken: string;
        expiresInSeconds: number;
    }>;
    reprint(dto: ReprintUnifiedDto): Promise<{
        success: boolean;
        message: string;
        reprintCount: any;
        orderId: string;
        requiresPayment: boolean;
        totalAmount: number;
        job: any;
    }>;
}
