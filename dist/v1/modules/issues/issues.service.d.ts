import { PrismaService } from '../../shared/prisma/prisma.service';
export declare const ISSUE_REASONS: readonly ["NOT_PRINTED", "BAD_QUALITY", "WRONG_PRINT", "WRONG_COUNT", "PAYMENT", "OTHER"];
export declare const ISSUE_RESOLUTIONS: readonly ["REPRINTED", "REFUNDED", "EXPLAINED"];
export declare class IssuesService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    private customerView;
    forOrder(orderId: string): Promise<{
        issue: any;
    }>;
    report(orderId: string, body: {
        reason?: unknown;
        note?: unknown;
    }): Promise<{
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
    resolve(req: any, id: string, resolutionRaw: unknown): Promise<{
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
