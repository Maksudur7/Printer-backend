import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  DESIGN_SERVICES,
  DOCUMENT_TYPES,
} from '../design-studio/design-pricing';
import type { ResolvedAppConfig } from './app-config';
import { printOptionsFrom, type PrintOptions } from './print-options';
import { money, mulQty } from '../../common/money';

/**
 * Per-shop (kiosk) settings: price overrides + enabled payment methods.
 *
 * Stored on the Kiosk row as JSON (null = inherit global Config prices /
 * all payment methods). Two parsing modes:
 *  - validate* (admin write path): strict — unknown keys, non-positive
 *    prices, unknown/empty payment methods are rejected with 400.
 *  - parse* (read path): tolerant — anything malformed in the DB is
 *    stripped/ignored so a bad row can never break ordering; it just
 *    falls back to the global price / all methods.
 */

export const SHOP_PAYMENT_METHODS = ['CASH', 'BKASH', 'NAGAD', 'CARD'] as const;
export type ShopPaymentMethod = (typeof SHOP_PAYMENT_METHODS)[number];

/** Default when a shop has not restricted anything: everything on. */
export const DEFAULT_PAYMENT_METHODS: ShopPaymentMethod[] = [
  ...SHOP_PAYMENT_METHODS,
];

export interface ShopPriceOverrides {
  bwPrice?: number;
  colorPrice?: number;
  photo4RPrice?: number;
  designPrices?: Record<string, number>;
  documentPrices?: Record<string, number>;
}

const FLAT_PRICE_KEYS = ['bwPrice', 'colorPrice', 'photo4RPrice'] as const;
const MAX_PRICE = 100000;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

const round2 = (n: number) => money(n);

/** Positive price or null (strings that parse as numbers are accepted,
 *  matching the global Config update behaviour). */
function positivePrice(v: unknown): number | null {
  if (typeof v !== 'number' && typeof v !== 'string') return null;
  if (typeof v === 'string' && v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= MAX_PRICE ? round2(n) : null;
}

/**
 * Tolerant read-path parse of stored overrides. Unknown keys and
 * invalid values are stripped; returns {} when nothing usable remains
 * (caller then charges global prices).
 */
export function parsePriceOverrides(input: unknown): ShopPriceOverrides {
  const out: ShopPriceOverrides = {};
  if (!isPlainObject(input)) return out;
  for (const key of FLAT_PRICE_KEYS) {
    const price = positivePrice(input[key]);
    if (price !== null) out[key] = price;
  }
  const nested = (
    raw: unknown,
    allowed: readonly string[],
  ): Record<string, number> | undefined => {
    if (!isPlainObject(raw)) return undefined;
    const prices: Record<string, number> = {};
    for (const key of allowed) {
      const price = positivePrice(raw[key]);
      if (price !== null) prices[key] = price;
    }
    return Object.keys(prices).length ? prices : undefined;
  };
  const designPrices = nested(input.designPrices, DESIGN_SERVICES);
  if (designPrices) out.designPrices = designPrices;
  const documentPrices = nested(input.documentPrices, DOCUMENT_TYPES);
  if (documentPrices) out.documentPrices = documentPrices;
  return out;
}

/**
 * Strict admin write-path validation. `null` clears the overrides
 * (back to global prices). Unknown keys are rejected, every price
 * must be a positive number, design/document keys must be real
 * service/doc types.
 */
export function validatePriceOverrides(
  input: unknown,
): ShopPriceOverrides | null {
  if (input === null) return null;
  if (!isPlainObject(input)) {
    throw new BadRequestException(
      'priceOverrides must be an object or null (null clears shop prices)',
    );
  }
  const allowedTop = new Set<string>([
    ...FLAT_PRICE_KEYS,
    'designPrices',
    'documentPrices',
  ]);
  for (const key of Object.keys(input)) {
    if (!allowedTop.has(key)) {
      throw new BadRequestException(
        `priceOverrides.${key} is not a recognised price field`,
      );
    }
  }
  const price = (v: unknown, label: string): number => {
    const parsed = positivePrice(v);
    if (parsed === null) {
      throw new BadRequestException(
        `${label} must be a number greater than 0 and at most ${MAX_PRICE}`,
      );
    }
    return parsed;
  };
  const out: ShopPriceOverrides = {};
  // null is how the form sends an empty box: use the general price.
  for (const key of FLAT_PRICE_KEYS) {
    if (input[key] !== undefined && input[key] !== null) {
      out[key] = price(input[key], `priceOverrides.${key}`);
    }
  }
  const nested = (
    raw: unknown,
    allowed: readonly string[],
    label: string,
  ): Record<string, number> | undefined => {
    if (raw === undefined || raw === null) return undefined;
    if (!isPlainObject(raw)) {
      throw new BadRequestException(`priceOverrides.${label} must be an object`);
    }
    const prices: Record<string, number> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (!allowed.includes(key)) {
        throw new BadRequestException(
          `priceOverrides.${label}.${key} is not a recognised type`,
        );
      }
      if (value !== null) prices[key] = price(value, `priceOverrides.${label}.${key}`);
    }
    return Object.keys(prices).length ? prices : undefined;
  };
  const designPrices = nested(input.designPrices, DESIGN_SERVICES, 'designPrices');
  if (designPrices) out.designPrices = designPrices;
  const documentPrices = nested(
    input.documentPrices,
    DOCUMENT_TYPES,
    'documentPrices',
  );
  if (documentPrices) out.documentPrices = documentPrices;
  return out;
}

/**
 * Tolerant read-path parse of stored payment methods. Null/missing/
 * malformed/empty all mean "no restriction" (all methods) — a shop
 * must never end up with zero ways to pay because of a bad row.
 */
export function parsePaymentMethods(input: unknown): ShopPaymentMethod[] {
  if (!Array.isArray(input)) return [...DEFAULT_PAYMENT_METHODS];
  const wanted = new Set(
    input.map((m) => String(m ?? '').trim().toUpperCase()),
  );
  const methods = SHOP_PAYMENT_METHODS.filter((m) => wanted.has(m));
  return methods.length ? [...methods] : [...DEFAULT_PAYMENT_METHODS];
}

/**
 * Strict admin write-path validation. `null` resets to all methods.
 * Otherwise a non-empty subset of CASH/BKASH/NAGAD/CARD (case
 * insensitive, duplicates removed, canonical order returned).
 */
export function validatePaymentMethods(
  input: unknown,
): ShopPaymentMethod[] | null {
  if (input === null) return null;
  if (!Array.isArray(input)) {
    throw new BadRequestException(
      'paymentMethods must be an array (subset of CASH, BKASH, NAGAD, CARD) or null',
    );
  }
  const wanted = new Set<string>();
  for (const raw of input) {
    const method = String(raw ?? '').trim().toUpperCase();
    if (!(SHOP_PAYMENT_METHODS as readonly string[]).includes(method)) {
      throw new BadRequestException(
        `paymentMethods contains unknown method "${String(raw)}" (allowed: CASH, BKASH, NAGAD, CARD)`,
      );
    }
    wanted.add(method);
  }
  if (!wanted.size) {
    throw new BadRequestException(
      'paymentMethods must enable at least one payment method',
    );
  }
  return SHOP_PAYMENT_METHODS.filter((m) => wanted.has(m));
}

/** Apply shop overrides onto a resolved global config (new object;
 *  the global config is never mutated). */
export function applyPriceOverrides(
  config: ResolvedAppConfig,
  overrides: ShopPriceOverrides | null | undefined,
): ResolvedAppConfig {
  const parsed = parsePriceOverrides(overrides);
  if (!Object.keys(parsed).length) return config;
  const designPrices = { ...config.designPrices, ...parsed.designPrices };
  return {
    ...config,
    bwPrice: parsed.bwPrice ?? config.bwPrice,
    colorPrice: parsed.colorPrice ?? config.colorPrice,
    photo4RPrice: parsed.photo4RPrice ?? config.photo4RPrice,
    // Legacy mirror stays in sync with the per-card design price.
    visitingCard100:
      parsed.designPrices?.VISITING_CARD !== undefined
        ? mulQty(parsed.designPrices.VISITING_CARD, 100)
        : config.visitingCard100,
    designPrices,
    documentPrices: { ...config.documentPrices, ...parsed.documentPrices },
  };
}

/**
 * Map a concrete payment method (gateway names included) onto the
 * shop-level switch that gates it. CARD gates both card gateways
 * (Stripe + SSLCommerz); bKash/Nagad/cash gate themselves.
 * Unknown methods map to null (not gated here; the caller rejects
 * them as unavailable as before).
 */
export function shopMethodFor(method: unknown): ShopPaymentMethod | null {
  switch (String(method ?? '').trim().toUpperCase()) {
    case 'CASH':
      return 'CASH';
    case 'BKASH':
      return 'BKASH';
    case 'NAGAD':
      return 'NAGAD';
    case 'CARD':
    case 'STRIPE':
    case 'SSLCOMMERZ':
      return 'CARD';
    default:
      return null;
  }
}

export function isPaymentMethodEnabled(
  enabled: unknown,
  method: unknown,
): boolean {
  const shopMethod = shopMethodFor(method);
  if (!shopMethod) return true;
  return parsePaymentMethods(enabled).includes(shopMethod);
}

/** Throw 400 { code: 'PAYMENT_METHOD_DISABLED' } when this shop has
 *  switched the method off. */
export function assertPaymentMethodEnabled(
  enabled: unknown,
  method: unknown,
): void {
  const shopMethod = shopMethodFor(method);
  if (!shopMethod) return;
  const methods = parsePaymentMethods(enabled);
  if (!methods.includes(shopMethod)) {
    throw new BadRequestException({
      code: 'PAYMENT_METHOD_DISABLED',
      method: String(method ?? '').trim().toUpperCase(),
      shopMethod,
      paymentMethods: methods,
      message: `${shopMethod} payment is not available at this shop. Please use: ${methods.join(', ')}.`,
    });
  }
}

/** A new shop is free until an admin sets a percent for it. Written out
 *  because the database column's own default is still 15. */
export const NEW_SHOP_COMMISSION = 0;

/** Agent-reported version string: keep it short and printable, drop
 *  anything else instead of failing the heartbeat/register. */
export function sanitizeSoftwareVersion(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const cleaned = v.trim().slice(0, 64);
  return /^[A-Za-z0-9][A-Za-z0-9._+\- ]*$/.test(cleaned) ? cleaned : undefined;
}

/**
 * Admin locks. LOCKABLE_FEATURES are the service names order creation
 * gates on, plus 'reprint' (reprint order creation). Aliases the
 * admin UI might send are normalized to the canonical service name.
 */
export const LOCKABLE_FEATURES = [
  'photo',
  'upload',
  'design',
  'document',
  'templates',
  'suit',
  'reprint',
] as const;
export type LockableFeature = (typeof LOCKABLE_FEATURES)[number];

const FEATURE_ALIASES: Record<string, LockableFeature> = {
  photo: 'photo',
  upload: 'upload',
  documentprint: 'upload',
  print: 'upload',
  design: 'design',
  document: 'document',
  documents: 'document',
  template: 'templates',
  templates: 'templates',
  suit: 'suit',
  reprint: 'reprint',
};

export interface ShopLocks {
  shopLocked: boolean;
  lockedFeatures: LockableFeature[];
  /** Same locks as the canonical frontend object shape. */
  featureLocks: Record<string, boolean>;
  priceEditLocked: boolean;
  paymentEditLocked: boolean;
  /** Set only for a shop the admin removed. */
  removed?: boolean;
}

export const NO_LOCKS: ShopLocks = {
  shopLocked: false,
  lockedFeatures: [],
  featureLocks: {
    photo: false,
    upload: false,
    design: false,
    document: false,
    template: false,
    reprint: false,
    suit: false,
  },
  priceEditLocked: false,
  paymentEditLocked: false,
};

/** Tolerant read-path parse of a stored lockedFeatures list. */
export function parseLockedFeatures(input: unknown): LockableFeature[] {
  if (!Array.isArray(input)) return [];
  const wanted = new Set<LockableFeature>();
  for (const raw of input) {
    const feature = FEATURE_ALIASES[String(raw ?? '').trim().toLowerCase()];
    if (feature) wanted.add(feature);
  }
  return LOCKABLE_FEATURES.filter((f) => wanted.has(f));
}

/** Strict admin write-path validation (null/[] clears the list). */
export function validateLockedFeatures(
  input: unknown,
): LockableFeature[] | null {
  if (input === null) return null;
  if (!Array.isArray(input)) {
    throw new BadRequestException(
      `lockedFeatures must be an array (subset of ${LOCKABLE_FEATURES.join(', ')}) or null`,
    );
  }
  const wanted = new Set<LockableFeature>();
  for (const raw of input) {
    const feature = FEATURE_ALIASES[String(raw ?? '').trim().toLowerCase()];
    if (!feature) {
      throw new BadRequestException(
        `lockedFeatures contains unknown feature "${String(raw)}" (allowed: ${LOCKABLE_FEATURES.join(', ')})`,
      );
    }
    wanted.add(feature);
  }
  return LOCKABLE_FEATURES.filter((f) => wanted.has(f));
}

/** Canonical frontend featureLocks object keys (template singular). */
export const FEATURE_LOCK_KEYS = [
  'photo',
  'upload',
  'design',
  'document',
  'template',
  'reprint',
  'suit',
] as const;

/** lockedFeatures list -> { photo: bool, upload: bool, ..., template: bool } */
export function featureLocksObject(
  locked: readonly string[] | null | undefined,
): Record<string, boolean> {
  const set = new Set(locked || []);
  const out: Record<string, boolean> = {};
  for (const key of FEATURE_LOCK_KEYS) {
    out[key] = set.has(key === 'template' ? 'templates' : key);
  }
  return out;
}

/**
 * Parse a locks PATCH body into the stored lockedFeatures list.
 * Accepts the canonical featureLocks object
 * { photo, upload, design, document, template, reprint } and/or the
 * lockedFeatures array; featureLocks false explicitly unlocks.
 * Returns undefined when neither field was sent.
 */
export function lockedFeaturesFromBody(
  body: any,
): LockableFeature[] | null | undefined {
  const hasArray = body?.lockedFeatures !== undefined;
  const hasObject = body?.featureLocks !== undefined;
  if (!hasArray && !hasObject) return undefined;
  const set = new Set<LockableFeature>(
    hasArray ? validateLockedFeatures(body.lockedFeatures) || [] : [],
  );
  if (hasObject) {
    if (body.featureLocks === null) {
      if (!hasArray) return null;
    } else {
      if (!isPlainObject(body.featureLocks)) {
        throw new BadRequestException(
          'featureLocks must be an object like { photo: true, upload: false }',
        );
      }
      for (const [key, value] of Object.entries(body.featureLocks)) {
        const feature = FEATURE_ALIASES[key.trim().toLowerCase()];
        if (!feature) {
          throw new BadRequestException(
            `featureLocks contains unknown feature "${key}" (allowed: photo, upload, design, document, template, reprint, suit)`,
          );
        }
        if (typeof value !== 'boolean') {
          throw new BadRequestException(`featureLocks.${key} must be true or false`);
        }
        if (value) set.add(feature);
        else set.delete(feature);
      }
    }
  }
  return LOCKABLE_FEATURES.filter((f) => set.has(f));
}

/** Locks from a kiosk row (missing columns/values = unlocked). */
export function parseShopLocks(kiosk: any): ShopLocks {
  if (!kiosk) return { ...NO_LOCKS, lockedFeatures: [], featureLocks: featureLocksObject([]) };
  const lockedFeatures = parseLockedFeatures(kiosk.lockedFeatures);
  return {
    // A removed shop is locked for good, whatever its own switch says.
    shopLocked: kiosk.shopLocked === true || !!kiosk.deletedAt,
    ...(kiosk.deletedAt ? { removed: true } : {}),
    lockedFeatures,
    featureLocks: featureLocksObject(lockedFeatures),
    priceEditLocked: kiosk.priceEditLocked === true,
    paymentEditLocked: kiosk.paymentEditLocked === true,
  };
}

/** 403 { code: 'SHOP_LOCKED' } when admin locked the whole shop. */
export function assertShopNotLocked(locks: ShopLocks | null | undefined) {
  if (locks?.removed) {
    throw new ForbiddenException({
      code: 'SHOP_REMOVED',
      message: 'This shop has been closed. Please use another shop.',
    });
  }
  if (locks?.shopLocked) {
    throw new ForbiddenException({
      code: 'SHOP_LOCKED',
      message:
        'This shop is temporarily locked by the admin. Please contact support.',
    });
  }
}

/** 403 { code: 'FEATURE_LOCKED', service } for a per-shop feature lock. */
export function assertFeatureNotLocked(
  locks: ShopLocks | null | undefined,
  feature: string,
) {
  assertShopNotLocked(locks);
  if (locks?.lockedFeatures.includes(feature as LockableFeature)) {
    throw new ForbiddenException({
      code: 'FEATURE_LOCKED',
      service: feature,
      message: `This service is locked for this shop by the admin. Please ask the shop counter.`,
    });
  }
}

/**
 * Printer routing roles (one printer per role per shop). Frontend
 * enum is uppercase AUTO|GENERAL|PHOTO|UPLOAD|DOCUMENT|DESIGN|
 * TEMPLATE|BW|COLOR; stored/returned internally lowercase, exposed
 * uppercase in admin printer views. AUTO/GENERAL = no specific
 * service, usable as fallback for any job.
 */
export const PRINTER_ROLES = [
  'auto',
  'general',
  'photo',
  'upload',
  'document',
  'design',
  'template',
  'bw',
  'color',
] as const;
export type PrinterRole = (typeof PRINTER_ROLES)[number];

export function validatePrinterRole(input: unknown): PrinterRole | null {
  if (input === null) return null;
  const role = String(input ?? '').trim().toLowerCase();
  if (!(PRINTER_ROLES as readonly string[]).includes(role)) {
    throw new BadRequestException(
      `role must be one of ${PRINTER_ROLES.map((r) => r.toUpperCase()).join(', ')} or null`,
    );
  }
  return role as PrinterRole;
}

/**
 * Routing pick: printers that can do the job's colour mode first, then
 * among them explicit role match, admin default, agent-reported Windows
 * default, then the first one. If none reports the capability, every
 * active printer stays eligible. Inactive printers are never picked.
 */
export function selectPrinterForRole(
  printers: any[] | undefined | null,
  role?: PrinterRole | string | null,
  isColor?: boolean,
): any | null {
  const usable = (printers || []).filter((p) => p && p.isActive !== false);
  if (!usable.length) return null;
  // Capability outranks role and default: a colour job must not come out
  // grey because the B&W machine is the default.
  const capable = usable.filter((p) =>
    isColor === undefined ? true
      : isColor ? p.supportsColor === true : p.supportsBW !== false,
  );
  const active = capable.length ? capable : usable;
  const byRole = (wanted: string) =>
    active.find(
      (p) => String(p.role ?? '').trim().toLowerCase() === wanted,
    );
  const wanted = String(role ?? '').trim().toLowerCase();
  if (wanted && wanted !== 'auto' && wanted !== 'general') {
    const exact = byRole(wanted);
    if (exact) return exact;
    // Service role missing: colour/BW role printer is next best.
    const byColour = byRole(isColor ? 'color' : 'bw');
    if (byColour) return byColour;
  }
  return (
    byRole('general') ||
    byRole('auto') ||
    active.find((p) => p.isDefault) ||
    active.find((p) => p.agentDefault) ||
    active[0]
  );
}

export interface ShopSettings {
  deviceId: string;
  name: string | null;
  priceOverrides: ShopPriceOverrides;
  paymentMethods: ShopPaymentMethod[];
  locks: ShopLocks;
  /** { role: windowsName } routing map for this shop's printers. */
  printerRoles: Record<string, string>;
  /** What customers may choose for a file; null = printers unknown. */
  printOptions: PrintOptions;
  /** The shop PC has never connected: nothing could be printed. */
  neverConnected: boolean;
  /** Whether the shop PC has been heard from in the last few minutes. */
  online: boolean;
}

interface KioskPrismaLike {
  kiosk?: {
    findUnique(args: any): Promise<any>;
  };
  printer?: {
    findMany(args: any): Promise<any[]>;
  };
}

/**
 * Load one shop's settings by deviceId (kiosk uuid also accepted,
 * matching resolveKiosk in the studio services).
 *
 * Tolerant mode (pricing/display): returns null when the shop is
 * unknown OR the DB is unreachable — display may fall back to global
 * prices.
 *
 * Strict mode (order creation / payment init): a DB error throws
 * 503 { code: 'CONFIG_UNAVAILABLE', retryable: true } instead of
 * silently treating a possibly-locked / price-overridden shop as
 * unlocked at global prices. Unknown shop still returns null so the
 * caller's own kiosk validation produces its usual error.
 */
const SHOP_SETTINGS_SELECT = {
  id: true,
  deletedAt: true,
  deviceId: true,
  name: true,
  priceOverrides: true,
  paymentMethods: true,
  shopLocked: true,
  lockedFeatures: true,
  priceEditLocked: true,
  paymentEditLocked: true,
  status: true,
  lastHeartbeat: true,
};

/** The agent reports every 30 s; allow several to be lost. */
const SHOP_SILENT_AFTER_MS = 3 * 60_000;

/**
 * The status to show. A shop PC that is switched off cannot say so, so a
 * shop not heard from lately is off, whatever it last reported.
 */
export function liveStatus(kiosk: { status: string; lastHeartbeat?: Date | string | null }): string {
  if (kiosk.status === 'OFFLINE' || kiosk.status === 'MAINTENANCE') return kiosk.status;
  const heard = kiosk.lastHeartbeat ? new Date(kiosk.lastHeartbeat).getTime() : 0;
  return Date.now() - heard < SHOP_SILENT_AFTER_MS ? kiosk.status : 'OFFLINE';
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function configUnavailable(): ServiceUnavailableException {
  return new ServiceUnavailableException({
    code: 'CONFIG_UNAVAILABLE',
    retryable: true,
    message:
      'Shop configuration could not be loaded. Please retry in a moment.',
  });
}

async function loadShopSettingsInternal(
  prisma: KioskPrismaLike,
  kioskDeviceId: string | null | undefined,
  strict: boolean,
): Promise<ShopSettings | null> {
  const rawId = String(kioskDeviceId ?? '').trim();
  if (!rawId) return null;
  if (!prisma?.kiosk?.findUnique) {
    // No kiosk delegate at all: in production this cannot happen
    // (Prisma always provides it); strict callers must not sell blind.
    if (strict) throw configUnavailable();
    return null;
  }
  let kiosk: any;
  try {
    kiosk = await prisma.kiosk.findUnique({
      where: { deviceId: rawId },
      select: SHOP_SETTINGS_SELECT,
    });
    if (!kiosk && UUID_PATTERN.test(rawId)) {
      kiosk = await prisma.kiosk.findUnique({
        where: { id: rawId },
        select: SHOP_SETTINGS_SELECT,
      });
    }
  } catch {
    if (strict) throw configUnavailable();
    return null;
  }
  if (!kiosk) return null;
  const printerRoles: Record<string, string> = {};
  let printOptions: PrintOptions = null;
  if (kiosk.id && prisma.printer?.findMany) {
    // Printer routing is not a sellability gate: a routing-read
    // failure degrades to default routing, never blocks/fakes a sale.
    const printers = await prisma.printer
      .findMany({
        where: { kioskId: kiosk.id, isActive: true },
        select: { role: true, windowsName: true, supportsColor: true,
          paperSizes: true, capabilities: true },
      })
      .catch(() => []);
    printOptions = printOptionsFrom(printers);
    for (const printer of printers || []) {
      if (printer?.role && printer?.windowsName) {
        const role = String(printer.role).toLowerCase();
        printerRoles[role] = printer.windowsName;
        printerRoles[role.toUpperCase()] = printer.windowsName;
      }
    }
  }
  return {
    deviceId: kiosk.deviceId,
    name: kiosk.name ?? null,
    priceOverrides: parsePriceOverrides(kiosk.priceOverrides),
    paymentMethods: parsePaymentMethods(kiosk.paymentMethods),
    locks: parseShopLocks(kiosk),
    printerRoles,
    printOptions,
    neverConnected: kiosk.lastHeartbeat === null,
    online: !['OFFLINE', 'MAINTENANCE'].includes(liveStatus(kiosk)),
  };
}

export async function loadShopSettings(
  prisma: KioskPrismaLike,
  kioskDeviceId?: string | null,
): Promise<ShopSettings | null> {
  return loadShopSettingsInternal(prisma, kioskDeviceId, false);
}

/** Order/payment path: DB error = 503 retryable, never fail-open. */
export async function loadShopSettingsStrict(
  prisma: KioskPrismaLike,
  kioskDeviceId?: string | null,
): Promise<ShopSettings | null> {
  return loadShopSettingsInternal(prisma, kioskDeviceId, true);
}
