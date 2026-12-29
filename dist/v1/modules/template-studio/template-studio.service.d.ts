import { PrismaService } from '../../shared/prisma/prisma.service';
import { StorageService } from '../../shared/storage/storage.service';
import { PrintGateway } from '../print-gateway/print.gateway';
import { CustomerService } from '../customer/customer.service';
import { CreateTemplateJobDto, ReprintTemplateJobDto } from './dto/create-template-job.dto';
export declare function designPageSizeMm(style: unknown): {
    widthMm?: number;
    heightMm?: number;
};
export declare class TemplateStudioService {
    private readonly prisma;
    private readonly printGateway;
    private readonly customerService;
    private readonly storage?;
    private readonly logger;
    constructor(prisma: PrismaService, printGateway: PrintGateway, customerService: CustomerService, storage?: StorageService | undefined);
    private get templateJobs();
    private resolveKiosk;
    private sanitize;
    private fileAvailable;
    createTemplateJob(dto: CreateTemplateJobDto): Promise<{
        success: boolean;
        duplicate: boolean;
        jobId: any;
        token: any;
        orderId: any;
        totalAmount: any;
        renderQueued: boolean;
        job: any;
        customer?: undefined;
    } | {
        success: boolean;
        jobId: any;
        token: any;
        orderId: string;
        customer: {
            id: any;
        } | null;
        totalAmount: number;
        renderQueued: boolean;
        job: any;
        duplicate?: undefined;
    }>;
    triggerRender(jobId: string, deviceId?: string): Promise<{
        success: boolean;
        jobId: string;
        status: any;
        renderQueued: boolean;
    }>;
    uploadOutput(jobId: string, deviceId: string | undefined, file: Express.Multer.File, kind?: string): Promise<{
        success: boolean;
        duplicate: boolean;
        jobId: string;
        kind: string;
        path: any;
        format?: undefined;
    } | {
        success: boolean;
        jobId: string;
        kind: string;
        path: string;
        duplicate?: undefined;
        format?: undefined;
    } | {
        success: boolean;
        jobId: string;
        kind: string;
        path: string;
        format: string;
        duplicate?: undefined;
    }>;
    findByToken(token: string): Promise<any>;
    private findByTokenRaw;
    findByIdPublic(jobId: string): Promise<any>;
    findById(jobId: string): Promise<any>;
    reprint(token: string, dto: ReprintTemplateJobDto): Promise<{
        success: boolean;
        message: string;
        reprintCount: any;
        orderId: string;
        requiresPayment: boolean;
        totalAmount: number;
        job: any;
    }>;
}
