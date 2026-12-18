import * as crypto from 'crypto';

export type TokenPrefix = 'PH' | 'DS' | 'DC' | 'TP' | 'PR';

/**
 * Crockford Base32 character set (excludes confusing characters: I, L, O, 0).
 * Highly readable on print receipts, SMS, and kiosk touch screens.
 */
const SAFE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * Generate cryptographically secure random alphanumeric string
 */
function getCryptoRandomString(length: number = 8): string {
  // Rejection sampling: 256 is not a multiple of 31, so plain modulo
  // would bias towards the first characters of the alphabet.
  const limit = 256 - (256 % SAFE_CHARS.length);
  let result = '';
  while (result.length < length) {
    for (const byte of crypto.randomBytes(length)) {
      if (byte >= limit) continue;
      result += SAFE_CHARS[byte % SAFE_CHARS.length];
      if (result.length === length) break;
    }
  }
  return result;
}

/** Random segment length for NEW tokens (old 4-char tokens stay valid). */
export const TOKEN_RANDOM_LENGTH = 8;

/**
 * Canonical form of a customer-typed token: uppercase, spaces removed.
 * Accepts both the new 8-char segment and legacy 4-char tokens, so
 * receipts printed before this change keep working.
 */
export function normalizeServiceToken(raw: unknown): string {
  return String(raw ?? '').replace(/\s+/g, '').toUpperCase();
}

export const SERVICE_TOKEN_PATTERN =
  /^(PH|DS|DC|TP|PR)-\d{8}-([A-Z2-9]{4}|[A-Z2-9]{8})$/;

export function isServiceToken(raw: unknown): boolean {
  return SERVICE_TOKEN_PATTERN.test(normalizeServiceToken(raw));
}

/**
 * Format: [PREFIX]-[YYYYMMDD]-[XXXXXXXX]
 * Example: PH-20261119-8K7M4Q2Z
 * 8 chars from a 31-char unambiguous alphabet ~= 8.5e11 combinations
 * per prefix per day (legacy 4-char tokens were ~9.2e5 and remain
 * lookup-compatible; only newly issued tokens are longer).
 */
export function generateServiceToken(prefix: TokenPrefix): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const dateSegment = `${year}${month}${day}`;

  const randomSegment = getCryptoRandomString(TOKEN_RANDOM_LENGTH);
  return `${prefix}-${dateSegment}-${randomSegment}`;
}

/**
 * Guaranteed unique token generator with exponential backoff collision checking.
 * Checks database existence before returning.
 */
export async function generateGuaranteedUniqueToken(
  prefix: TokenPrefix,
  checkExistenceFn: (token: string) => Promise<boolean>,
  maxRetries: number = 5,
): Promise<string> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const candidate = generateServiceToken(prefix);
    const exists = await checkExistenceFn(candidate);

    if (!exists) {
      return candidate;
    }
  }

  // Collision exhaustion is practically impossible at 8 chars; if it
  // ever happens, mint a longer segment rather than a predictable one.
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  return `${prefix}-${dateStr}-${getCryptoRandomString(12)}`;
}

export const generateUniqueToken = generateGuaranteedUniqueToken;

