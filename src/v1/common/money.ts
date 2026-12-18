/**
 * Exact money math for BDT.
 *
 * Storage is Prisma `Decimal(12,2)` (Postgres numeric) — never Float.
 * All arithmetic here is integer paisa (1 taka = 100 paisa), so a
 * price x quantity, a commission percent or a day-end sum can never
 * drift by float error (0.1 + 0.2 !== 0.3 class of bugs).
 *
 * API contract is unchanged: amounts cross the wire as plain numbers
 * in taka with at most 2 decimals (see MoneyInterceptor, which turns
 * Prisma Decimal instances back into numbers for JSON). Internally,
 * convert with toPaisa() before computing and fromPaisa() after.
 */

export type MoneyInput =
  | number
  | string
  | { toString(): string }
  | null
  | undefined;

/** Decimal.js / Prisma Decimal instances carry d/e/s internals. */
export function isDecimalLike(v: unknown): v is { toString(): string } {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    Array.isArray(o.d) &&
    typeof o.e === 'number' &&
    typeof o.s === 'number' &&
    typeof (v as { toFixed?: unknown }).toFixed === 'function'
  );
}

/**
 * Parse a decimal string into integer paisa, rounding half-up (away
 * from zero) past the 2nd decimal. String parsing avoids binary
 * float error: toPaisa('2.675') === 268, toPaisa(2.675) also 268
 * because String(2.675) === '2.675'.
 */
export function toPaisa(value: MoneyInput): number {
  if (value === null || value === undefined) return 0;
  const raw = String(value).trim();
  if (!raw) return 0;
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(raw);
  if (!m || (m[2] === '' && !m[3])) return 0;
  const sign = m[1] === '-' ? -1 : 1;
  const intPart = m[2] || '0';
  let frac = m[3] || '';
  const exp = m[4] ? parseInt(m[4], 10) : 0;
  // Apply exponent by shifting the decimal point in the digit string.
  let digits = intPart + frac;
  let point = intPart.length + exp; // digits before the decimal point
  if (point <= 0) {
    digits = '0'.repeat(-point) + digits;
    point = 0;
  } else if (point > digits.length) {
    digits = digits + '0'.repeat(point - digits.length);
  }
  const whole = digits.slice(0, point) || '0';
  frac = digits.slice(point);
  const paisaDigits = (frac + '00').slice(0, 2);
  let paisa = parseInt(whole, 10) * 100 + parseInt(paisaDigits, 10);
  // Round half-up on the first discarded digit.
  if (frac.length > 2 && frac[2] >= '5') paisa += 1;
  return sign * paisa;
}

/** Integer paisa -> taka number with exactly 2dp value. */
export function fromPaisa(paisa: number): number {
  return Math.round(paisa) / 100;
}

/** Normalize any money input to a 2dp taka number. */
export function money(value: MoneyInput): number {
  return fromPaisa(toPaisa(value));
}

/** Money as a fixed 2dp string for gateways ('40.00'). */
export function moneyString(value: MoneyInput): string {
  const paisa = toPaisa(value);
  const sign = paisa < 0 ? '-' : '';
  const abs = Math.abs(paisa);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function addMoney(...values: MoneyInput[]): number {
  return fromPaisa(values.reduce<number>((sum, v) => sum + toPaisa(v), 0));
}

export function subMoney(a: MoneyInput, b: MoneyInput): number {
  return fromPaisa(toPaisa(a) - toPaisa(b));
}

/** Unit price x integer quantity (copies/pages/sheets), exact. */
export function mulQty(unitPrice: MoneyInput, qty: number): number {
  const q = Math.floor(Number(qty)) || 0;
  return fromPaisa(toPaisa(unitPrice) * q);
}

/**
 * Money x a decimal multiplier (paper 1.3, double-side 1.6, colour
 * 1.5, preset 0.6...). The multiplier is parsed as an exact rational
 * from its decimal string, so 2.50 x 1.3 = 3.25 exactly, never
 * 3.249999. Rounds half-up to the paisa.
 */
export function mulRate(amount: MoneyInput, multiplier: MoneyInput): number {
  const paisa = toPaisa(amount);
  const raw = String(multiplier ?? '0').trim();
  const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(raw);
  if (!m) return 0;
  const sign = m[1] === '-' ? -1 : 1;
  const frac = m[3] || '';
  const numerator = parseInt((m[2] || '0') + frac || '0', 10);
  const denominator = 10 ** frac.length;
  const product = paisa * numerator;
  const rounded =
    Math.floor((Math.abs(product) * 2 + denominator) / (2 * denominator));
  return fromPaisa(sign * (product < 0 ? -rounded : rounded));
}

/**
 * Percent of an amount (commission). Percent may carry 2 decimals
 * (15, 12.5, 1.85 gateway fee...): computed in basis points, exact,
 * rounded half-up to the paisa.
 */
export function percentOf(amount: MoneyInput, percent: MoneyInput): number {
  const basisPoints = toPaisa(percent); // percent x100, exact 2dp
  const product = toPaisa(amount) * basisPoints;
  const rounded = Math.floor((Math.abs(product) * 2 + 10000) / 20000);
  return fromPaisa(product < 0 ? -rounded : rounded);
}

/** -1 / 0 / 1 comparison in paisa (Decimal-safe). */
export function compareMoney(a: MoneyInput, b: MoneyInput): number {
  const d = toPaisa(a) - toPaisa(b);
  return d === 0 ? 0 : d > 0 ? 1 : -1;
}

export function moneyEquals(a: MoneyInput, b: MoneyInput): boolean {
  return toPaisa(a) === toPaisa(b);
}

/** Paid covers total, allowing 1 paisa gateway rounding tolerance. */
export function moneyCovers(paid: MoneyInput, total: MoneyInput): boolean {
  return toPaisa(total) > 0 && toPaisa(paid) + 1 >= toPaisa(total);
}

/**
 * Deep-convert Prisma Decimal instances in a response payload to
 * plain 2dp numbers so the JSON API shape does not change when the
 * columns became Decimal (Decimal would otherwise serialize as a
 * string and break every frontend price display).
 */
export function decimalsToNumbers<T>(value: T): T {
  if (isDecimalLike(value)) return money(value) as T;
  if (Array.isArray(value)) return value.map(decimalsToNumbers) as T;
  if (value && typeof value === 'object') {
    if (value instanceof Date || Buffer.isBuffer(value)) return value;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = decimalsToNumbers(v);
    }
    return out as T;
  }
  return value;
}
