export type GatewayMethod = 'SSLCOMMERZ' | 'BKASH' | 'NAGAD';
export interface GatewayConfig {
    method: GatewayMethod;
    configured: boolean;
    live: boolean;
    baseUrl: string;
    missing: string[];
}
export declare function gatewayConfig(method: GatewayMethod): GatewayConfig;
export declare function notConfigured(method: GatewayMethod): {
    success: boolean;
    paymentUrl: null;
    url: null;
    paymentStatus: string;
    message: string;
};
export declare function amountCoversOrder(paid: number, orderTotal: number): boolean;
export declare function sslcommerzInitPayload(order: any, tranId: string, appUrl: string, frontendUrl: string): URLSearchParams;
export declare function bkashCreatePayload(order: any, appUrl: string): {
    mode: string;
    payerReference: any;
    callbackURL: string;
    amount: string;
    currency: string;
    intent: string;
    merchantInvoiceNumber: any;
};
export declare function parseGatewayCallback(method: GatewayMethod, body: any): {
    orderId: any;
    transactionId: any;
    valId: any;
    amount: number;
    status: string;
};
