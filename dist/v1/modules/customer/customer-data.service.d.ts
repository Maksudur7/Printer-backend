import { PrismaService } from '../../shared/prisma/prisma.service';
import { StorageService } from '../../shared/storage/storage.service';
import { CustomerService } from './customer.service';
export declare class CustomerDataService {
    private readonly prisma;
    private readonly storage;
    private readonly customers;
    private readonly logger;
    constructor(prisma: PrismaService, storage: StorageService, customers: CustomerService);
    summary(rawPhone: string): Promise<{
        id: string;
        name: string | null;
        maskedPhone: string;
        orders: number;
        files: number;
        firstOrderAt: Date | null;
        lastOrderAt: Date | null;
        runningOrders: number[];
    }>;
    erase(id: string): Promise<{
        success: boolean;
        deletedFiles: number;
        keptOrders: number;
    }>;
    private ordersOf;
    private running;
    private filesOf;
}
