import type { RawBodyRequest } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';
import type { Request } from 'express';
export declare class PaymentsController {
    private readonly paymentsService;
    private readonly refundsService;
    constructor(paymentsService: PaymentsService, refundsService: RefundsService);
    initiatePayment(body: {
        orderId: string;
        method?: string;
        clientRequestId?: string;
    }): Promise<{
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
    initPayment(orderId: string, body?: {
        method?: string;
        clientRequestId?: string;
    }): Promise<{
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
    cashIntent(body: {
        orderId: string;
        clientRequestId?: string;
    }): Promise<{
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
    cashConfirm(body: {
        orderId: string;
        operatorConfirmed?: boolean;
    }, req: any): Promise<{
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
    paymentSuccess(session_id: string, orderId: string, res: any): Promise<any>;
    sslcommerzIpn(body: any): Promise<any>;
    sslcommerzSuccess(body: any, res: any): Promise<any>;
    sslcommerzFail(body: any, res: any): any;
    sslcommerzCancel(body: any, res: any): any;
    bkashCallback(query: any, res: any): Promise<any>;
    private get site();
    private checkoutUrl;
    private finishAtBrowser;
    nagadCallback(body: any): Promise<any>;
    stripeWebhook(req: RawBodyRequest<Request>): Promise<{
        received: boolean;
    }>;
    cashPending(req: any, kioskId?: string, limit?: string, includeUnmarked?: string, maxAgeDays?: string): Promise<{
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
    createRefund(body: Parameters<RefundsService['create']>[0], req: any): Promise<{
        orderNumber?: any;
        fileName?: any;
        shopName?: any;
        phone?: any;
        transactionId?: any;
        id: any;
        orderId: any;
        paymentId: any;
        amount: any;
        method: any;
        status: any;
        reason: any;
        note: any;
        gatewayRef: any;
        requestedBy: any;
        approvedBy: any;
        completedAt: any;
        createdAt: any;
        updatedAt: any;
        manual: boolean;
    }>;
    listRefunds(status?: string): Promise<any>;
    getRefund(id: string): Promise<{
        orderNumber?: any;
        fileName?: any;
        shopName?: any;
        phone?: any;
        transactionId?: any;
        id: any;
        orderId: any;
        paymentId: any;
        amount: any;
        method: any;
        status: any;
        reason: any;
        note: any;
        gatewayRef: any;
        requestedBy: any;
        approvedBy: any;
        completedAt: any;
        createdAt: any;
        updatedAt: any;
        manual: boolean;
    }>;
    approveRefund(id: string, req: any): Promise<{
        orderNumber?: any;
        fileName?: any;
        shopName?: any;
        phone?: any;
        transactionId?: any;
        id: any;
        orderId: any;
        paymentId: any;
        amount: any;
        method: any;
        status: any;
        reason: any;
        note: any;
        gatewayRef: any;
        requestedBy: any;
        approvedBy: any;
        completedAt: any;
        createdAt: any;
        updatedAt: any;
        manual: boolean;
    }>;
    manualConfirmRefund(id: string, body: {
        confirmed?: boolean;
        note?: string;
        reference?: string;
    }, req: any): Promise<{
        orderNumber?: any;
        fileName?: any;
        shopName?: any;
        phone?: any;
        transactionId?: any;
        id: any;
        orderId: any;
        paymentId: any;
        amount: any;
        method: any;
        status: any;
        reason: any;
        note: any;
        gatewayRef: any;
        requestedBy: any;
        approvedBy: any;
        completedAt: any;
        createdAt: any;
        updatedAt: any;
        manual: boolean;
    }>;
    failRefund(id: string, body?: {
        note?: string;
    }): Promise<{
        orderNumber?: any;
        fileName?: any;
        shopName?: any;
        phone?: any;
        transactionId?: any;
        id: any;
        orderId: any;
        paymentId: any;
        amount: any;
        method: any;
        status: any;
        reason: any;
        note: any;
        gatewayRef: any;
        requestedBy: any;
        approvedBy: any;
        completedAt: any;
        createdAt: any;
        updatedAt: any;
        manual: boolean;
    }>;
    findAll(page?: string, limit?: string): Promise<{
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
