import { Prisma } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
export interface TakenRow {
    kioskId: string;
    cash: boolean;
    rate: any;
    amount: any;
    orders: number;
}
export interface SettledRow {
    kioskId: string;
    direction: string;
    amount: any;
}
export declare function shopAccount(taken: TakenRow[], settled: SettledRow[]): {
    orders: number;
    cash: number;
    online: number;
    commission: number;
    paidByShop: number;
    paidToShop: number;
    balance: number;
};
export declare class ShopAccountsService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    private taken;
    month(monthRaw?: string, kioskId?: string): Promise<{
        perKiosk: {
            kioskId: string;
            kioskName: string;
            removed: boolean;
            commissionRate: null;
            ordersPaid: number;
            paymentsCount: number;
            cashOrders: number;
            gatewayOrders: number;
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
        month: string;
        timezone: string;
        currency: string;
    }>;
    all(): Promise<{
        orders: number;
        cash: number;
        online: number;
        commission: number;
        paidByShop: number;
        paidToShop: number;
        balance: number;
        kioskId: string;
        name: string;
        commissionRate: Prisma.Decimal;
        removed: boolean;
    }[]>;
    settlements(kioskId?: string): Prisma.PrismaPromise<{
        kioskId: string;
        method: string;
        amount: Prisma.Decimal;
        id: string;
        createdAt: Date;
        direction: string;
        reference: string | null;
        note: string | null;
        recordedBy: string | null;
    }[]>;
    record(body: any, recordedBy?: string): Promise<{
        kioskId: string;
        method: string;
        amount: Prisma.Decimal;
        id: string;
        createdAt: Date;
        direction: string;
        reference: string | null;
        note: string | null;
        recordedBy: string | null;
    }>;
    insights(daysRaw?: string): Promise<{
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
}
