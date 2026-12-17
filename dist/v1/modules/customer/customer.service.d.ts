import { PrismaService } from '../../shared/prisma/prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
export declare class CustomerService {
    private readonly prisma;
    private readonly logger;
    constructor(prisma: PrismaService);
    findOrCreate(rawPhone: string, name?: string, email?: string, pin?: string): Promise<any>;
    create(dto: CreateCustomerDto): Promise<any>;
    searchByPhone(rawPhone: string): Promise<any>;
    findById(id: string): Promise<any>;
    getCustomerJobs(id: string): Promise<{
        customerId: any;
        phone: any;
        maskedPhone: string;
        name: any;
        totalJobs: any;
        photoJobs: any;
        designJobs: any;
        documentJobs: any;
        orders: any;
    }>;
    getCustomerHistory(id: string, page?: number, limit?: number, serviceType?: string): Promise<{
        customerId: string;
        phone: any;
        name: any;
        page: number;
        limit: number;
        totalItems: number;
        items: any[];
    }>;
    verifyCustomerPin(phone: string, pin: string): Promise<boolean>;
    exportCustomerData(id: string): Promise<{
        exportedAt: string;
        compliance: string;
        customer: {
            id: any;
            phone: any;
            name: any;
            email: any;
            totalJobs: any;
            totalSpent: any;
            lastVisitAt: any;
            createdAt: any;
        };
        summary: {
            totalPhotoJobs: any;
            totalDesignJobs: any;
            totalDocumentJobs: any;
            totalOrders: any;
        };
        jobs: {
            photoJobs: any;
            designJobs: any;
            documentJobs: any;
        };
        orders: any;
    }>;
}
