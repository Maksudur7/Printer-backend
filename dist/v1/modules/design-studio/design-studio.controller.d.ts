import { DesignStudioService } from './design-studio.service';
import { CreateDesignJobDto } from './dto/create-design-job.dto';
import { ReprintDesignJobDto } from './dto/reprint-design-job.dto';
export declare class DesignStudioController {
    private readonly designStudioService;
    constructor(designStudioService: DesignStudioService);
    createJob(dto: CreateDesignJobDto): Promise<{
        success: boolean;
        jobId: any;
        token: any;
        orderId: any;
        customer: any;
        totalAmount: number;
        renderQueued: boolean;
        job: any;
    }>;
    uploadOutput(jobId: string, file: Express.Multer.File, kind: string, req: any): Promise<{
        success: boolean;
        jobId: string;
        kind: string;
        path: string;
    }>;
    renderJob(jobId: string): Promise<{
        success: boolean;
        message: string;
        jobId: any;
        status: string;
        renderQueued: boolean;
    }>;
    getByToken(token: string): Promise<any>;
    getById(jobId: string): Promise<any>;
    reprint(token: string, dto: ReprintDesignJobDto): Promise<{
        success: boolean;
        message: string;
        reprintCount: any;
        orderId: any;
        requiresPayment: boolean;
        totalAmount: number;
        job: any;
    }>;
    getTemplates(): Promise<any[]>;
}
