import { ServiceUnavailableException } from '@nestjs/common';
export interface VerifiedPayment {
    orderId: string | null;
    transactionId: string | null;
    amount: number;
}
export declare class GatewayUnreachable extends ServiceUnavailableException {
    constructor(name: string);
}
export declare function forgetBkashSession(): void;
export declare function bkashPost(path: string, body: unknown, ms?: number): Promise<any>;
export declare function queryBkash(paymentID: string): Promise<VerifiedPayment | null>;
export declare function executeBkash(paymentID: string): Promise<VerifiedPayment>;
export declare function validateSslcommerz(valId: string): Promise<VerifiedPayment>;
export declare function findSslcommerzPayment(tranId: string): Promise<string | null>;
