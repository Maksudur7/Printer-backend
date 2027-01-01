/**
 * Which proxies may tell us the customer's address (Express "trust proxy").
 *
 * Without it every visitor behind the web frontend's /api proxy shares one
 * IP, and therefore one rate limit. It is opt-in: trusting a proxy that does
 * not overwrite X-Forwarded-For lets anyone invent an address and slip past
 * the login and AI limits.
 *
 * TRUST_PROXY: unset/false = off, a number = proxy hop count, or a list of
 * addresses / subnets / "loopback".
 */
export function trustProxySetting(raw?: string): false | number | string {
  const value = (raw || '').trim();
  if (!value || value.toLowerCase() === 'false') return false;
  if (/^\d+$/.test(value)) return Number(value) || false;
  // "true" would trust every hop, including ones the client made up.
  if (value.toLowerCase() === 'true') return false;
  return value;
}

export const DEFAULT_AI_RATE_PER_MINUTE = 30;

/** AI previews allowed per customer IP per minute (a shop's Wi-Fi shares one). */
export function aiRatePerMinute(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.AI_RATE_LIMIT_PER_MINUTE);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_AI_RATE_PER_MINUTE;
}

/**
 * Steps every customer takes (upload, order, choose how to pay). Mobile
 * operators put hundreds of phones behind one address, and a shop's Wi-Fi is
 * one address too, so this has to fit a crowd. Logins, codes and reprint
 * tokens keep their own low limits.
 */
export const CUSTOMER_STEP = { default: { limit: 60, ttl: 60_000 } };

export const DEFAULT_RATE_PER_MINUTE = 600;

/** Requests to one endpoint allowed per IP per minute, unless it sets its own. */
export function ratePerMinute(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.RATE_LIMIT_PER_MINUTE);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_RATE_PER_MINUTE;
}
