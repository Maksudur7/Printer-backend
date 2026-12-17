import { CustomerService } from './customer.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
export declare class CustomerController {
    private readonly customerService;
    constructor(customerService: CustomerService);
    create(dto: CreateCustomerDto): Promise<any>;
    searchByPhone(phone: string): Promise<any>;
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
    getCustomerHistory(id: string, page?: string, limit?: string, serviceType?: string): Promise<{
        customerId: string;
        phone: any;
        name: any;
        page: number;
        limit: number;
        totalItems: number;
        items: any[];
    }>;
    exportData(id: string): Promise<{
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
    findById(id: string): Promise<any>;
    verifyPin(body: {
        phone: string;
        pin: string;
    }): Promise<{
        success: boolean;
    }>;
}
