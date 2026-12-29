import { PrismaService } from '../../shared/prisma/prisma.service';
import { PrintGateway } from '../print-gateway/print.gateway';
import { StorageService } from '../../shared/storage/storage.service';
import { GatewayMethod } from './gateways';
export declare class PaymentsService {
    private readonly prisma;
    private readonly printGateway;
    private readonly storage?;
    private stripe;
    private rechecking;
    private readonly logger;
    private readonly appUrl;
    private readonly frontendUrl;
    constructor(prisma: PrismaService, printGateway: PrintGateway, storage?: StorageService | undefined);
    private resolveFileUrl;
    private dispatchPrint;
    private assertShopPaymentMethod;
    initPayment(orderId: string, method?: string): Promise<{
        success: boolean;
        paymentUrl: null;
        url: null;
        paymentStatus: string;
        message: string;
    } | {
        success: boolean;
        url: any;
        paymentUrl: any;
        transactionId: any;
    } | {
        url: any;
        paymentUrl: any;
        message: string;
        success: boolean;
    }>;
    initGatewayPayment(order: any, method: GatewayMethod): Promise<{
        success: boolean;
        paymentUrl: null;
        url: null;
        paymentStatus: string;
        message: string;
    } | {
        success: boolean;
        url: any;
        paymentUrl: any;
        transactionId: any;
    }>;
    completeGatewayPayment(method: GatewayMethod, body: any): Promise<any>;
    private orderOfSession;
    private completeGatewayPaymentInternal;
    private commissionRate;
    recheckOpenPayments(now?: number): Promise<number>;
    private markStripeSettled;
    paymentSuccess(payload: any): Promise<{
        message: string;
        orderId: any;
    }>;
    static cashIntentTxnId(orderId: string): string;
    recordCashIntent(orderId: string): Promise<{
        message: string;
        orderId: string;
        success: boolean;
        alreadyPaid: boolean;
        requiresOperatorConfirmation?: undefined;
        paymentStatus?: undefined;
        printStatus?: undefined;
        totalAmount?: undefined;
    } | {
        message: string;
        orderId: string;
        success: boolean;
        requiresOperatorConfirmation: boolean;
        paymentStatus: "PENDING" | "PARTIAL" | "FAILED" | "REFUNDED";
        printStatus: import("@prisma/client").$Enums.PrintStatus;
        totalAmount: number;
        alreadyPaid?: undefined;
    }>;
    confirmCashPayment(orderId: string, kioskScope?: string): Promise<{
        message: string;
        orderId: string;
        success: boolean;
        alreadyPaid: boolean;
        dispatched: boolean;
        awaitingPhoto?: undefined;
    } | {
        message: string;
        orderId: string;
        success: boolean;
        alreadyPaid: boolean;
        dispatched: boolean;
        awaitingPhoto: boolean;
    }>;
    listCashPending(opts?: {
        kioskScope?: string;
        kioskId?: string;
        limit?: number;
        fullPhone?: boolean;
        includeUnmarked?: boolean;
        maxAgeDays?: number;
    }): Promise<{
        success: boolean;
        count: number;
        orders: {
            createdAt: Date;
            ageSeconds: number;
            userPhone?: any;
            orderId: any;
            id: any;
            orderNumber: any;
            token: any;
            serviceType: any;
            kioskId: any;
            totalAmount: number;
            paidAmount: number;
            amountDue: number;
            currency: string;
            paymentStatus: any;
            printStatus: any;
            cashIntent: boolean;
            cashIntentAt: any;
            fileName: any;
            copyCount: any;
            paperSize: any;
            customerName: any;
            phoneLast4: string | null;
        }[];
    }>;
    handleWebhook(rawBody: Buffer, signature: string): Promise<{
        received: boolean;
    }>;
    findAll(page?: number, limit?: number): Promise<{
        orderId: string;
        method: import("@prisma/client").$Enums.PaymentMethod;
        amount: import("@prisma/client-runtime-utils").Decimal;
        status: import("@prisma/client").$Enums.PaymentState;
        commissionRate: import("@prisma/client-runtime-utils").Decimal | null;
        id: string;
        createdAt: Date;
        settledAt: Date | null;
        transactionId: string | null;
    }[]>;
    findOne(id: string): Promise<{
        orderId: string;
        method: import("@prisma/client").$Enums.PaymentMethod;
        amount: import("@prisma/client-runtime-utils").Decimal;
        status: import("@prisma/client").$Enums.PaymentState;
        commissionRate: import("@prisma/client-runtime-utils").Decimal | null;
        id: string;
        createdAt: Date;
        settledAt: Date | null;
        transactionId: string | null;
    }>;
}
