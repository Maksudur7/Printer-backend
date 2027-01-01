/**
 * BD payment gateways: SSLCommerz, bKash (tokenized checkout), Nagad.
 * Env-configured; sandbox by default. No credentials in code.
 * Honest errors when not configured — never fake a payment.
 */
import { Logger } from '@nestjs/common';
import { money, moneyCovers, moneyString } from '../../common/money';
import type { ShopPaymentMethod } from '../config/shop-config';

/** Shown to customers; the technical reason goes to the server log. */
export const METHOD_UNAVAILABLE_MESSAGE =
  'এই পেমেন্ট মাধ্যম এখন চালু নেই। দোকানে নগদে দিন, বা অন্য মাধ্যম বেছে নিন।';

const logger = new Logger('PaymentGateways');

export type GatewayMethod = 'SSLCOMMERZ' | 'BKASH' | 'NAGAD';

export interface GatewayConfig {
  method: GatewayMethod;
  configured: boolean;
  live: boolean;
  baseUrl: string;
  missing: string[];
}

/** Text copied from .env.example is not a key: it must not switch a method on. */
const PLACEHOLDER = /^(your[_-]|change[_-]?me|replace[_-]|x{3,}$|<)/i;

/** An environment value, or '' when unset or still the example text. */
export function envValue(name: string): string {
  const value = (process.env[name] || '').trim();
  return PLACEHOLDER.test(value) ? '' : value;
}

export const stripeConfigured = () => !!envValue('STRIPE_SECRET_KEY');

const env = envValue;
const truthy = (k: string) => ['true', '1', 'yes'].includes(env(k).toLowerCase());

export function gatewayConfig(method: GatewayMethod): GatewayConfig {
  if (method === 'SSLCOMMERZ') {
    const live = truthy('SSLCOMMERZ_IS_LIVE');
    const missing = ['SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASSWORD'].filter((k) => !env(k));
    return { method, configured: missing.length === 0, live, missing,
      baseUrl: live ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com' };
  }
  if (method === 'BKASH') {
    const live = truthy('BKASH_IS_LIVE');
    const missing = ['BKASH_APP_KEY', 'BKASH_APP_SECRET', 'BKASH_USERNAME', 'BKASH_PASSWORD'].filter((k) => !env(k));
    return { method, configured: missing.length === 0, live, missing,
      baseUrl: live ? 'https://tokenized.pay.bka.sh/v1.2.0-beta'
                     : 'https://tokenized.sandbox.bka.sh/v1.2.0-beta' };
  }
  const live = truthy('NAGAD_IS_LIVE');
  const missing = ['NAGAD_MERCHANT_ID', 'NAGAD_PUBLIC_KEY', 'NAGAD_PRIVATE_KEY'].filter((k) => !env(k));
  return { method, configured: missing.length === 0, live, missing,
    baseUrl: live ? 'https://api.mynagad.com/api/dfs'
                   : 'http://sandbox.mynagad.com:10080/remote-payment-gateway-1.0/api/dfs' };
}

export function notConfigured(method: GatewayMethod) {
  const c = gatewayConfig(method);
  logger.warn(`${method} is not configured (missing: ${c.missing.join(', ')})`);
  return { success: false, paymentUrl: null, url: null, paymentStatus: 'PENDING',
    message: METHOD_UNAVAILABLE_MESSAGE };
}

/** Of a shop's enabled methods, the ones a customer can actually pay with. */
export function availableShopMethods(
  enabled: readonly ShopPaymentMethod[],
): ShopPaymentMethod[] {
  const works: Record<ShopPaymentMethod, boolean> = {
    CASH: true,
    BKASH: gatewayConfig('BKASH').configured,
    // Payment start for Nagad is not implemented (see initGatewayPayment).
    NAGAD: false,
    CARD: gatewayConfig('SSLCOMMERZ').configured || stripeConfigured(),
  };
  return enabled.filter((m) => works[m]);
}

/** Amount must cover order total (tolerance 1 paisa, exact paisa math). */
export function amountCoversOrder(paid: any, orderTotal: any): boolean {
  return Number.isFinite(Number(paid)) && moneyCovers(paid, orderTotal);
}

export function sslcommerzInitPayload(order: any, tranId: string, appUrl: string) {
  return new URLSearchParams({
    store_id: env('SSLCOMMERZ_STORE_ID'),
    store_passwd: env('SSLCOMMERZ_STORE_PASSWORD'),
    total_amount: moneyString(order.totalAmount || 0),
    currency: 'BDT',
    tran_id: tranId,
    success_url: `${appUrl}/v1/payments/sslcommerz/success`,
    // SSLCommerz POSTs the customer back, so these are server routes too.
    fail_url: `${appUrl}/v1/payments/sslcommerz/fail`,
    cancel_url: `${appUrl}/v1/payments/sslcommerz/cancel`,
    ipn_url: `${appUrl}/v1/payments/sslcommerz/ipn`,
    product_category: 'printing',
    product_profile: 'general',
    // Printed and collected at the shop: nothing is shipped.
    shipping_method: 'NO',
    num_of_item: '1',
    emi_option: '0',
    product_name: `Print order ${order.id.slice(0, 8)}`,
    cus_name: order.userPhone || 'Customer',
    cus_phone: order.userPhone || '01700000000',
    // Required by SSLCommerz; customers are never asked for these.
    cus_email: order.userEmail || env('SUPPORT_EMAIL') || 'customer@example.com',
    cus_add1: order.kiosk?.location || 'Bangladesh',
    cus_city: 'Dhaka',
    cus_postcode: '1000',
    cus_country: 'Bangladesh',
    value_a: order.id,
  });
}

export function bkashCreatePayload(order: any, appUrl: string) {
  return {
    mode: '0011',
    payerReference: order.userPhone || order.id.slice(0, 11),
    callbackURL: `${appUrl}/v1/payments/bkash/callback?orderId=${order.id}`,
    amount: moneyString(order.totalAmount || 0),
    currency: 'BDT',
    intent: 'sale',
    merchantInvoiceNumber: order.id,
  };
}

/** Parse/validate gateway callback bodies into a common shape. */
export function parseGatewayCallback(method: GatewayMethod, body: any) {
  if (method === 'SSLCOMMERZ') {
    return { orderId: body?.value_a || null, transactionId: body?.tran_id || null,
      valId: body?.val_id || null, amount: money(body?.amount),
      status: String(body?.status || '').toUpperCase() };
  }
  if (method === 'BKASH') {
    return { orderId: body?.orderId || null, transactionId: body?.paymentID || body?.trxID || null,
      valId: body?.paymentID || null, amount: money(body?.amount),
      status: String(body?.status || '').toLowerCase() };
  }
  return { orderId: body?.order_id || body?.orderId || null,
    transactionId: body?.payment_ref_id || body?.issuer_payment_ref || null,
    valId: body?.payment_ref_id || null, amount: money(body?.amount),
    status: String(body?.status || '').toUpperCase() };
}
