import { TemplateStudioService } from './template-studio.service';
import { CreateTemplateJobDto, ReprintTemplateJobDto } from './dto/create-template-job.dto';
export declare class TemplateStudioController {
    private readonly templateStudioService;
    constructor(templateStudioService: TemplateStudioService);
    createJob(dto: CreateTemplateJobDto): Promise<{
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
    uploadOutput(jobId: string, file: Express.Multer.File, kind: string, req: any): Promise<{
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
    renderJob(jobId: string, req: any): Promise<{
        success: boolean;
        jobId: string;
        status: any;
        renderQueued: boolean;
    }>;
    getByToken(token: string): Promise<any>;
    getById(jobId: string): Promise<any>;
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
