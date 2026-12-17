import { DocumentStudioService } from './document-studio.service';
import { CreateDocumentJobDto } from './dto/create-document-job.dto';
import { ReprintDocumentJobDto } from './dto/reprint-document-job.dto';
export declare class DocumentStudioController {
    private readonly documentStudioService;
    constructor(documentStudioService: DocumentStudioService);
    createJob(dto: CreateDocumentJobDto): Promise<{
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
    reprint(token: string, dto: ReprintDocumentJobDto): Promise<{
        success: boolean;
        message: string;
        reprintCount: any;
        orderId: any;
        requiresPayment: boolean;
        totalAmount: number;
        job: any;
    }>;
    getTypes(): Promise<any[]>;
}
