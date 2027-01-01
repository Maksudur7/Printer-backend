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
