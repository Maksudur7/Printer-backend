import { PrismaService } from '../../shared/prisma/prisma.service';
export declare class ReportsService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    private get db();
    private scopeKiosk;
    dayEnd(req: any, dateRaw?: string, kioskIdRaw?: string): Promise<{
        kioskId: string | null;
        perKiosk: {
            kioskName: any;
            ordersCreated: any;
            kioskId: string | null;
            commissionRate: number | null;
            ordersPaid: number;
            paymentsCount: number;
            cashOrders: number;
            gatewayOrders: number;
            cashCollected: number;
            gatewayCollected: number;
            grossCollected: number;
            byMethod: Record<string, number>;
            byService: Record<string, number>;
            commissionAmount: number;
            shopShare: number;
            netSettlement: number;
            shopDue: number;
            platformDueToShop: number;
        }[];
        commissionRate: number | null;
        ordersPaid: number;
        paymentsCount: number;
        cashOrders: number;
        gatewayOrders: number;
        cashCollected: number;
        gatewayCollected: number;
        grossCollected: number;
        byMethod: Record<string, number>;
        byService: Record<string, number>;
        commissionAmount: number;
        shopShare: number;
        netSettlement: number;
        shopDue: number;
        platformDueToShop: number;
        date: string;
        timezone: string;
        currency: string;
        ordersCreated: any;
    }>;
    jobHistory(req: any, query: Record<string, string | undefined>): Promise<{
        data: any;
        total: any;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    shopUsage(deviceId?: string): Promise<{
        date: string;
        timezone: string;
        currency: string;
        generatedAt: Date;
        shops: any[];
    }>;
    queueEstimate(orderId: string): Promise<{
        orderId: any;
        kioskId: any;
        paymentStatus: any;
        printStatus: any;
        queueLength: any;
        position: any;
        jobsAhead: any;
        estMinutes: number;
    }>;
}
