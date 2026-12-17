import type { RawBodyRequest } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import type { Request } from 'express';
export declare class PaymentsController {
    private readonly paymentsService;
    constructor(paymentsService: PaymentsService);
    initiatePayment(body: {
        orderId: string;
        method?: string;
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
        paymentStatus: any;
        printStatus: any;
        totalAmount: any;
        alreadyPaid?: undefined;
    }>;
    cashConfirm(body: {
        orderId: string;
        operatorConfirmed?: boolean;
    }): Promise<{
        message: string;
        orderId: string;
        success: boolean;
        alreadyPaid: boolean;
        dispatched: boolean;
    }>;
    paymentSuccess(session_id: string, orderId: string, res: any): Promise<any>;
    sslcommerzIpn(body: any): Promise<{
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
    sslcommerzSuccess(body: any, res: any): Promise<any>;
    bkashCallback(query: any, res: any): Promise<any>;
    nagadCallback(body: any): Promise<{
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
    stripeWebhook(req: RawBodyRequest<Request>): Promise<{
        received: boolean;
    }>;
    cashPending(req: any, kioskId?: string, limit?: string, includeUnmarked?: string, maxAgeDays?: string): Promise<{
        success: boolean;
        count: any;
        orders: any;
    }>;
    findAll(page?: string, limit?: string): Promise<any>;
    findOne(id: string): Promise<any>;
}
