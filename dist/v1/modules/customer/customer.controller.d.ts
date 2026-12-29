import { CustomerService } from './customer.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
export declare class CustomerController {
    private readonly customerService;
    constructor(customerService: CustomerService);
    create(dto: CreateCustomerDto): Promise<{
        id: string;
    }>;
    searchByPhone(phone: string): Promise<any>;
    getCustomerJobs(id: string): Promise<{
        customerId: string;
        phone: string;
        maskedPhone: string;
        name: string | null;
        totalJobs: number;
        photoJobs: {
            orderId: string | null;
            kioskId: string;
            status: import("@prisma/client").$Enums.PhotoJobStatus;
            id: string;
            createdAt: Date;
            updatedAt: Date;
            copyCount: number;
            totalAmount: import("@prisma/client-runtime-utils").Decimal;
            token: string;
            customerId: string | null;
            originalImagePath: string;
            processedImagePath: string | null;
            sheetImagePath: string | null;
            thumbnailPath: string | null;
            bgColor: string;
            bgRemoved: boolean;
            previewFlagged: boolean;
            restoreImagePath: string | null;
            suitType: string | null;
            layoutPreset: string;
            govtPreset: string | null;
            brightness: number;
            contrast: number;
            saturation: number;
            sharpness: number;
            smoothing: number;
            paperType: import("@prisma/client").$Enums.PaperType;
            printerName: string | null;
            unitPrice: import("@prisma/client-runtime-utils").Decimal;
            reprintCount: number;
            lastReprintAt: Date | null;
        }[];
        designJobs: {
            orderId: string | null;
            kioskId: string;
            serviceType: import("@prisma/client").$Enums.DesignService;
            status: import("@prisma/client").$Enums.DesignJobStatus;
            id: string;
            createdAt: Date;
            updatedAt: Date;
            copyCount: number;
            totalAmount: import("@prisma/client-runtime-utils").Decimal;
            token: string;
            customerId: string | null;
            paperSize: string;
            unitPrice: import("@prisma/client-runtime-utils").Decimal;
            reprintCount: number;
            lastReprintAt: Date | null;
            templateId: string;
            templateName: string;
            previewImagePath: string | null;
            printFilePath: string | null;
            designData: import("@prisma/client/runtime/client").JsonValue;
            isDoubleSide: boolean;
        }[];
        documentJobs: {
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
        }[];
        orders: {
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
            userPhone: string | null;
            customerId: string | null;
            userId: string | null;
            userEmail: string | null;
            filePath: string | null;
            fileUrl: string | null;
            fileName: string | null;
            isColor: boolean;
            isDuplex: boolean;
            orientation: string;
            paperSize: string;
            fitMode: string;
            printStatus: import("@prisma/client").$Enums.PrintStatus;
        }[];
    }>;
    getCustomerHistory(id: string, page?: string, limit?: string, serviceType?: string): Promise<{
        customerId: string;
        phone: string;
        name: string | null;
        page: number;
        limit: number;
        totalItems: number;
        items: any[];
    }>;
    exportData(id: string): Promise<{
        exportedAt: string;
        compliance: string;
        customer: {
            id: string;
            phone: string;
            name: string | null;
            email: string | null;
            totalJobs: number;
            totalSpent: number;
            lastVisitAt: Date | null;
            createdAt: Date;
        };
        summary: {
            totalPhotoJobs: number;
            totalDesignJobs: number;
            totalDocumentJobs: number;
            totalOrders: number;
        };
        jobs: {
            photoJobs: {
                token: string;
                layoutPreset: string;
                paperType: import("@prisma/client").$Enums.PaperType;
                copyCount: number;
                totalAmount: import("@prisma/client-runtime-utils").Decimal;
                status: import("@prisma/client").$Enums.PhotoJobStatus;
                createdAt: Date;
                reprintCount: number;
                hasProcessedImage: boolean;
                hasThumbnail: boolean;
            }[];
            designJobs: {
                token: string;
                templateName: string;
                serviceType: import("@prisma/client").$Enums.DesignService;
                copyCount: number;
                totalAmount: import("@prisma/client-runtime-utils").Decimal;
                status: import("@prisma/client").$Enums.DesignJobStatus;
                createdAt: Date;
                reprintCount: number;
                hasPrintFile: boolean;
            }[];
            documentJobs: {
                token: string;
                docType: import("@prisma/client").$Enums.DocumentType;
                copyCount: number;
                totalAmount: import("@prisma/client-runtime-utils").Decimal;
                status: import("@prisma/client").$Enums.DocumentJobStatus;
                createdAt: Date;
                reprintCount: number;
                hasOutputFile: boolean;
            }[];
        };
        orders: {
            id: string;
            orderNumber: number;
            serviceType: import("@prisma/client").$Enums.ServiceType;
            totalAmount: import("@prisma/client-runtime-utils").Decimal | null;
            paidAmount: import("@prisma/client-runtime-utils").Decimal;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            printStatus: import("@prisma/client").$Enums.PrintStatus;
            createdAt: Date;
            payments: {
                amount: import("@prisma/client-runtime-utils").Decimal;
                method: import("@prisma/client").$Enums.PaymentMethod;
                transactionId: string | null;
                createdAt: Date;
            }[];
        }[];
    }>;
    findById(id: string): Promise<any>;
    verifyPin(body: {
        phone: string;
        pin: string;
    }): Promise<{
        success: boolean;
    }>;
}
