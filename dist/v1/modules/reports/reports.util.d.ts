import { MoneyInput } from '../../common/money';
export declare const DHAKA_OFFSET_MS: number;
export declare function dhakaToday(now?: Date): string;
export declare function dhakaDayRange(date: string): {
    start: Date;
    end: Date;
};
export declare function dhakaMonthRange(month: string): {
    start: Date;
    end: Date;
};
export declare const stuckOrders: (now?: number) => {
    paymentStatus: "COMPLETED";
    OR: ({
        printStatus: "FAILED";
        updatedAt?: undefined;
    } | {
        printStatus: {
            in: ("QUEUED" | "PRINTING")[];
        };
        updatedAt: {
            lt: Date;
        };
    })[];
};
export declare const round2: (n: MoneyInput) => number;
export interface DayEndPayment {
    amount: MoneyInput;
    method: string;
    orderId: string;
    kioskId: string;
    serviceType?: string;
    commissionRate?: MoneyInput | null;
}
export interface DayEndSummary {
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
}
export declare function summarizeDayEnd(payments: DayEndPayment[], commissionRate: MoneyInput, kioskId: string | null): DayEndSummary;
export declare function mergeDayEnd(rows: DayEndSummary[]): DayEndSummary;
export declare function estimateWaitMinutes(jobsAhead: number, pagesAhead: number): number;
