import { PrismaService } from '../../shared/prisma/prisma.service';
import { PrintGateway } from '../print-gateway/print.gateway';
import { StorageService } from '../../shared/storage/storage.service';
import { GatewayMethod } from './gateways';
export declare class PaymentsService {
    private readonly prisma;
    private readonly printGateway;
    private readonly storage?;
    private stripe;
    private readonly appUrl;
    private readonly frontendUrl;
    constructor(prisma: PrismaService, printGateway: PrintGateway, storage?: StorageService | undefined);
    private resolveFileUrl;
    private dispatchPrint;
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
    completeGatewayPayment(method: GatewayMethod, body: any): Promise<{
        success: boolean;
        paymentUrl: null;
        url: null;
        paymentStatus: string;
        message: string;
    } | {
        message: string;
        orderId: any;
        duplicate: boolean;
        dispatched?: undefined;
    } | {
        message: string;
        orderId: any;
        dispatched: boolean;
        duplicate?: undefined;
    }>;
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
        paymentStatus: any;
        printStatus: any;
        totalAmount: any;
        alreadyPaid?: undefined;
    }>;
    confirmCashPayment(orderId: string): Promise<{
        message: string;
        orderId: string;
        success: boolean;
        alreadyPaid: boolean;
        dispatched: boolean;
    }>;
    listCashPending(opts?: {
        kioskScope?: string;
        kioskId?: string;
        limit?: number;
        includeUnmarked?: boolean;
        maxAgeDays?: number;
    }): Promise<{
        success: boolean;
        count: any;
        orders: any;
    }>;
    handleWebhook(rawBody: Buffer, signature: string): Promise<{
        received: boolean;
    }>;
    findAll(page?: number, limit?: number): Promise<any>;
    findOne(id: string): Promise<any>;
}
