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
    record(body: any, recordedBy?: string): Promise<{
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
    insights(daysRaw?: string): Promise<{
        days: number;
        created: number;
        paid: number;
        printed: number;
        stuck: number;
        income: number;
        openIssues: number;
        issues: number;
        customers: number;
        returning: number;
    }>;
}
