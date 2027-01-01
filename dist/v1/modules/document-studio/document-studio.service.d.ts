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
        jobId: string;
        token: string;
        orderId: string;
        customer: {
            id: any;
        } | null;
        totalAmount: number;
        renderQueued: boolean;
        job: any;
    }>;
    triggerRender(jobId: string): Promise<{
        success: boolean;
        message: string;
        jobId: string;
        status: string;
        renderQueued: boolean;
    }>;
    findByToken(token: string): Promise<any>;
    private findByTokenRaw;
    findByIdPublic(jobId: string): Promise<any>;
    findById(jobId: string): Promise<{
        customer: {
            name: string | null;
            id: string;
            createdAt: Date;
            updatedAt: Date;
            phone: string;
            email: string | null;
            notes: string | null;
            pinHash: string | null;
            totalJobs: number;
            totalSpent: import("@prisma/client-runtime-utils").Decimal;
            lastVisitAt: Date | null;
            isBlocked: boolean;
        } | null;
        order: {
            kioskId: string;
            serviceType: import("@prisma/client").$Enums.ServiceType;
            id: string;
            createdAt: Date;
            updatedAt: Date;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            paidAmount: import("@prisma/client-runtime-utils").Decimal;
            orderNumber: number;
            pageCount: number | null;
            copyCount: number;
            totalAmount: import("@prisma/client-runtime-utils").Decimal | null;
            fileName: string | null;
            userPhone: string | null;
            customerId: string | null;
            userId: string | null;
            userEmail: string | null;
            filePath: string | null;
            fileUrl: string | null;
            isColor: boolean;
            isDuplex: boolean;
            orientation: string;
            paperSize: string;
            fitMode: string;
            printStatus: import("@prisma/client").$Enums.PrintStatus;
        } | null;
    } & {
        orderId: string | null;
        kioskId: string;
        status: import("@prisma/client").$Enums.DocumentJobStatus;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        pageCount: number;
        copyCount: number;
        totalAmount: import("@prisma/client-runtime-utils").Decimal;
        token: string;
        docType: import("@prisma/client").$Enums.DocumentType;
        customerId: string | null;
        isColor: boolean;
        paperSize: string;
        reprintCount: number;
        lastReprintAt: Date | null;
        previewImagePath: string | null;
        inputDataPath: string | null;
        outputFilePath: string | null;
        docData: import("@prisma/client/runtime/client").JsonValue;
    }>;
    reprint(token: string, dto: ReprintDocumentJobDto): Promise<{
        success: boolean;
        message: string;
        reprintCount: number;
        orderId: string;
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
