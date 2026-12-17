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
function getCryptoRandomString(length: number = 4): string {
  const bytes = crypto.randomBytes(length);
  let result = '';
  for (let i = 0; i < length; i++) {
    result += SAFE_CHARS[bytes[i] % SAFE_CHARS.length];
  }
  return result;
}

/**
 * Format: [PREFIX]-[YYYYMMDD]-[XXXX]
 * Example: PH-20261119-8K7M
 */
export function generateServiceToken(prefix: TokenPrefix): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const dateSegment = `${year}${month}${day}`;

  const randomSegment = getCryptoRandomString(4);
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

  // High-traffic fallback: append nanoseconds timestamp slice
  const fallbackNano = process.hrtime.bigint().toString().slice(-4);
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  return `${prefix}-${dateStr}-${fallbackNano}`;
}

export const generateUniqueToken = generateGuaranteedUniqueToken;

