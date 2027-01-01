import type { ShopPaymentMethod } from '../config/shop-config';
export declare const METHOD_UNAVAILABLE_MESSAGE = "\u098F\u0987 \u09AA\u09C7\u09AE\u09C7\u09A8\u09CD\u099F \u09AE\u09BE\u09A7\u09CD\u09AF\u09AE \u098F\u0996\u09A8 \u099A\u09BE\u09B2\u09C1 \u09A8\u09C7\u0987\u0964 \u09A6\u09CB\u0995\u09BE\u09A8\u09C7 \u09A8\u0997\u09A6\u09C7 \u09A6\u09BF\u09A8, \u09AC\u09BE \u0985\u09A8\u09CD\u09AF \u09AE\u09BE\u09A7\u09CD\u09AF\u09AE \u09AC\u09C7\u099B\u09C7 \u09A8\u09BF\u09A8\u0964";
export type GatewayMethod = 'SSLCOMMERZ' | 'BKASH' | 'NAGAD';
export interface GatewayConfig {
    method: GatewayMethod;
    configured: boolean;
    live: boolean;
    baseUrl: string;
    missing: string[];
}
export declare function envValue(name: string): string;
export declare const stripeConfigured: () => boolean;
export declare function gatewayConfig(method: GatewayMethod): GatewayConfig;
export declare function notConfigured(method: GatewayMethod): {
    success: boolean;
    paymentUrl: null;
    url: null;
    paymentStatus: string;
    message: string;
};
export declare function availableShopMethods(enabled: readonly ShopPaymentMethod[]): ShopPaymentMethod[];
export declare function amountCoversOrder(paid: any, orderTotal: any): boolean;
export declare function sslcommerzInitPayload(order: any, tranId: string, appUrl: string): URLSearchParams;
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
