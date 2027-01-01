/**
 * The network half of bKash and SSLCommerz: asks the payment company
 * whether money really arrived. Nothing here changes an order.
 */
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { envValue, gatewayConfig } from './gateways';

/** What the payment company says it received. */
export interface VerifiedPayment {
  orderId: string | null;
  transactionId: string | null;
  amount: number;
}

/** The company did not answer: the money may or may not have moved. */
export class GatewayUnreachable extends ServiceUnavailableException {
  constructor(name: string) {
    super({ code: 'PAYMENT_UNCONFIRMED', retryable: true,
      message: `${name} did not answer; the payment is still being checked` });
  }
}

async function readJson(name: string, url: string, init: RequestInit, ms: number): Promise<any> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
    return (await res.json()) ?? {};
  } catch {
    throw new GatewayUnreachable(name);
  }
}

// ── bKash ─────────────────────────────────────────────────────────────
let bkashSession: { key: string; token: string; until: number } | null = null;

export function forgetBkashSession() {
  bkashSession = null;
}

async function bkashToken(): Promise<string> {
  const { baseUrl } = gatewayConfig('BKASH');
  const key = `${baseUrl}|${envValue('BKASH_APP_KEY')}`;
  if (bkashSession?.key === key && bkashSession.until > Date.now()) return bkashSession.token;
  const data = await readJson('bKash', `${baseUrl}/tokenized/checkout/token/grant`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json',
      username: envValue('BKASH_USERNAME'), password: envValue('BKASH_PASSWORD'),
    },
    body: JSON.stringify({
      app_key: envValue('BKASH_APP_KEY'), app_secret: envValue('BKASH_APP_SECRET'),
    }),
  }, 15_000);
  if (!data.id_token) {
    throw new BadRequestException(`bKash token grant failed: ${data.statusMessage || 'no token'}`);
  }
  // Valid for an hour; bKash asks merchants not to request one per payment.
  const seconds = Math.min(Number(data.expires_in) || 0, 3600) - 300;
  bkashSession = seconds > 0
    ? { key, token: data.id_token, until: Date.now() + seconds * 1000 }
    : null;
  return data.id_token;
}

export async function bkashPost(path: string, body: unknown, ms = 30_000): Promise<any> {
  const call = async () => readJson('bKash', `${gatewayConfig('BKASH').baseUrl}/tokenized/checkout/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json',
      Authorization: await bkashToken(), 'X-APP-Key': envValue('BKASH_APP_KEY'),
    },
    body: JSON.stringify(body),
  }, ms);
  const data = await call();
  // Every real answer has a statusCode; without one the token was refused.
  if (bkashSession && !data.statusCode && !data.transactionStatus && !data.bkashURL) {
    forgetBkashSession();
    return call();
  }
  return data;
}

function readBkash(data: any): VerifiedPayment | null {
  if (String(data?.transactionStatus || '').toLowerCase() !== 'completed') return null;
  if (data.currency && String(data.currency).toUpperCase() !== 'BDT') {
    throw new BadRequestException('bKash currency mismatch');
  }
  return {
    // Execute and query name this field differently.
    orderId: data.merchantInvoiceNumber || data.merchantInvoice || null,
    transactionId: data.trxID || null,
    amount: parseFloat(data.amount),
  };
}

/** Has this bKash payment been taken? null = no. */
export async function queryBkash(paymentID: string): Promise<VerifiedPayment | null> {
  return readBkash(await bkashPost('payment/status', { paymentID }));
}

/**
 * Take the money the customer approved. A slow or repeated execute may
 * have succeeded already, so any answer but "Completed" is checked.
 */
export async function executeBkash(paymentID: string): Promise<VerifiedPayment> {
  let reason = '';
  try {
    const data = await bkashPost('execute', { paymentID });
    const done = readBkash(data);
    if (done) return done;
    reason = data.statusMessage || data.transactionStatus || '';
  } catch (err) {
    if (!(err instanceof GatewayUnreachable)) throw err;
  }
  const found = await queryBkash(paymentID);
  if (found) return found;
  throw new BadRequestException(`bKash execute failed: ${reason || 'not completed'}`);
}

// ── SSLCommerz ────────────────────────────────────────────────────────
function sslcommerzUrl(page: string, query: Record<string, string>): string {
  const q = new URLSearchParams({
    ...query, store_id: envValue('SSLCOMMERZ_STORE_ID'),
    store_passwd: envValue('SSLCOMMERZ_STORE_PASSWORD'), v: '1', format: 'json',
  });
  return `${gatewayConfig('SSLCOMMERZ').baseUrl}/validator/api/${page}?${q}`;
}

/** The only trusted source for an SSLCommerz payment. */
export async function validateSslcommerz(valId: string): Promise<VerifiedPayment> {
  const v = await readJson('SSLCommerz',
    sslcommerzUrl('validationserverAPI.php', { val_id: valId }), {}, 15_000);
  if (!['VALID', 'VALIDATED'].includes(String(v.status || '').toUpperCase())) {
    throw new BadRequestException('SSLCommerz validation failed');
  }
  if (v.currency && String(v.currency).toUpperCase() !== 'BDT') {
    throw new BadRequestException('SSLCommerz currency mismatch');
  }
  return {
    orderId: v.value_a || null, transactionId: v.tran_id || null,
    amount: parseFloat(v.amount),
  };
}

/** The val_id of a paid transaction, for when no callback reached us. */
export async function findSslcommerzPayment(tranId: string): Promise<string | null> {
  const data = await readJson('SSLCommerz',
    sslcommerzUrl('merchantTransIDvalidationAPI.php', { tran_id: tranId }), {}, 15_000);
  const list: any[] = Array.isArray(data.element) ? data.element : [];
  return list.find((e) => e?.val_id &&
    ['VALID', 'VALIDATED'].includes(String(e.status || '').toUpperCase()))?.val_id ?? null;
}
