import { IssuesService } from './issues.service';
export declare class IssuesController {
    private readonly issues;
    constructor(issues: IssuesService);
    forOrder(orderId: string): Promise<{
        issue: any;
    }>;
    report(orderId: string, body: any): Promise<{
        issue: any;
    }>;
    list(req: any, status?: string): Promise<{
        phone?: string | null | undefined;
        orderNumber: number;
        serviceType: import("@prisma/client").$Enums.ServiceType;
        fileName: string | null;
        totalAmount: import("@prisma/client-runtime-utils").Decimal | null;
        paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
        printStatus: import("@prisma/client").$Enums.PrintStatus;
        shopName: string;
        customerName: string | null;
        phoneLast4: string | null;
        orderId: string;
        kioskId: string;
        status: string;
        id: string;
        createdAt: Date;
        note: string | null;
        reason: string;
        resolution: string | null;
        resolvedBy: string | null;
        resolvedAt: Date | null;
    }[]>;
    resolve(req: any, id: string, body: any): Promise<{
        orderId: string;
        kioskId: string;
        status: string;
        id: string;
        createdAt: Date;
        note: string | null;
        reason: string;
        resolution: string | null;
        resolvedBy: string | null;
        resolvedAt: Date | null;
    }>;
}
