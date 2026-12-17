import { PrismaService } from '../../shared/prisma/prisma.service';
import { PrintGateway } from '../print-gateway/print.gateway';
import { CustomerService } from '../customer/customer.service';
import { CreateDocumentJobDto } from './dto/create-document-job.dto';
import { ReprintDocumentJobDto } from './dto/reprint-document-job.dto';
import { StorageService } from '../../shared/storage/storage.service';
export declare class DocumentStudioService {
    private readonly prisma;
    private readonly printGateway;
    private readonly customerService;
    private readonly storage?;
    private readonly logger;
    constructor(prisma: PrismaService, printGateway: PrintGateway, customerService: CustomerService, storage?: StorageService | undefined);
    private resolveKiosk;
    private sanitize;
    private assertDataSize;
    private fileAvailable;
    createDocumentJob(dto: CreateDocumentJobDto): Promise<{
        success: boolean;
        jobId: any;
        token: any;
        orderId: any;
        customer: any;
        totalAmount: number;
        renderQueued: boolean;
        job: any;
    }>;
    triggerRender(jobId: string): Promise<{
        success: boolean;
        message: string;
        jobId: any;
        status: string;
        renderQueued: boolean;
    }>;
    findByToken(token: string): Promise<any>;
    private findByTokenRaw;
    findByIdPublic(jobId: string): Promise<any>;
    findById(jobId: string): Promise<any>;
    reprint(token: string, dto: ReprintDocumentJobDto): Promise<{
        success: boolean;
        message: string;
        reprintCount: any;
        orderId: any;
        requiresPayment: boolean;
        totalAmount: number;
        job: any;
    }>;
    uploadOutput(jobId: string, deviceId: string, file: Express.Multer.File, kind?: string): Promise<{
        success: boolean;
        jobId: string;
        kind: string;
        path: string;
    }>;
    getTypes(): Promise<any[]>;
}
