import { ReportsService } from './reports.service';
import { ShopAccountsService } from './shop-accounts.service';
export declare class ReportsController {
    private readonly reports;
    private readonly accounts;
    constructor(reports: ReportsService, accounts: ShopAccountsService);
    insights(days?: string): Promise<{
        days: number;
        from: string;
        created: number;
        paid: number;
        printed: number;
        stuck: number;
        sales: number;
        commission: number;
        openIssues: number;
        issues: number;
        customers: number;
        returning: number;
    }>;
    shopAccounts(): Promise<{
        orders: number;
        cash: number;
        online: number;
        commission: number;
        paidByShop: number;
        paidToShop: number;
        balance: number;
        kioskId: string;
        name: string;
        commissionRate: import("@prisma/client-runtime-utils").Decimal;
        removed: boolean;
    }[]>;
    settlements(kioskId?: string): import("@prisma/client").Prisma.PrismaPromise<{
        kioskId: string;
        method: string;
        amount: import("@prisma/client-runtime-utils").Decimal;
        id: string;
        createdAt: Date;
        direction: string;
        reference: string | null;
        note: string | null;
        recordedBy: string | null;
    }[]>;
    recordSettlement(req: any, body: any): Promise<{
        kioskId: string;
        method: string;
        amount: import("@prisma/client-runtime-utils").Decimal;
        id: string;
        createdAt: Date;
        direction: string;
        reference: string | null;
        note: string | null;
        recordedBy: string | null;
    }>;
    month(month?: string, kioskId?: string): Promise<{
        perKiosk: {
            kioskId: string;
            kioskName: string;
            removed: boolean;
            commissionRate: null;
            ordersPaid: number;
            paymentsCount: number;
            cashCollected: number;
            gatewayCollected: number;
            grossCollected: number;
            byMethod: {};
            byService: {};
            commissionAmount: number;
            shopShare: number;
            netSettlement: number;
            shopDue: number;
            platformDueToShop: number;
        }[];
        kioskId: string | null;
        commissionRate: number | null;
        ordersPaid: number;
        paymentsCount: number;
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
        month: string;
        timezone: string;
        currency: string;
    }>;
    dayEnd(req: any, date?: string, kioskId?: string): Promise<{
        kioskId: string | null;
        perKiosk: {
            kioskName: any;
            ordersCreated: any;
            kioskId: string | null;
            commissionRate: number | null;
            ordersPaid: number;
            paymentsCount: number;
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
    shopUsage(): Promise<{
        date: string;
        timezone: string;
        currency: string;
        generatedAt: Date;
        shops: any[];
    }>;
}
export declare class JobsController {
    private readonly reports;
    constructor(reports: ReportsService);
    history(req: any, query: Record<string, string>): Promise<{
        data: any;
        total: any;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    queue(orderId: string): Promise<{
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
