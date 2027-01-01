import { ForbiddenException } from '@nestjs/common';
import {
  DESIGN_SERVICES,
  DOCUMENT_TYPES,
  envDesignBase,
  envDocumentBase,
} from '../design-studio/design-pricing';
import { money, mulQty } from '../../common/money';
import {
  applyPriceOverrides,
  assertFeatureNotLocked,
  assertShopNotLocked,
  configUnavailable,
  loadShopSettings,
  loadShopSettingsStrict,
} from './shop-config';

/**
 * One admin-config contract for the whole product: every price, the
 * service on/off switches and the home banner live in the single DB
 * Config row (edited from the admin page). Env vars only seed the
 * initial defaults when that row is first created.
 *
 * Display paths (pricing table, banner, template/type lists) may fall
 * back to env-seeded defaults when the DB is unreachable. Order
 * creation / payment paths are FAIL-CLOSED: a DB error while reading
 * prices, service switches or shop locks throws 503
 * CONFIG_UNAVAILABLE (retryable) — a transient failure must never
 * sell at default prices, re-enable a switched-off service, or
 * unlock an admin-locked shop.
 */

export type ServiceName =
  | 'photo'
  | 'upload'
  | 'design'
  | 'document'
  | 'templates'
  | 'suit';

export const SERVICE_NAMES: ServiceName[] = [
  'photo',
  'upload',
  'design',
  'document',
  'templates',
  'suit',
];

/** Config column per service flag. */
export const SERVICE_COLUMNS: Record<ServiceName, string> = {
  photo: 'photoEnabled',
  upload: 'uploadEnabled',
  design: 'designEnabled',
  document: 'documentEnabled',
  templates: 'templatesEnabled',
  suit: 'suitEnabled',
};

/** Suit is OFF by default (placeholder assets must not be sold). */
export const SERVICE_DEFAULTS: Record<ServiceName, boolean> = {
  photo: true,
  upload: true,
  design: true,
  document: true,
  templates: true,
  suit: false,
};

/** Config column per design service / document type base price. */
export const DESIGN_PRICE_COLUMNS: Record<string, string> = {
  VISITING_CARD: 'priceDesignVisitingCard',
  ID_CARD_STUDENT: 'priceDesignIdCardStudent',
  ID_CARD_OFFICE: 'priceDesignIdCardOffice',
  BANNER: 'priceDesignBanner',
  POSTER: 'priceDesignPoster',
  LEAFLET: 'priceDesignLeaflet',
  WEDDING_CARD: 'priceDesignWeddingCard',
  MILAD_CARD: 'priceDesignMiladCard',
  CASH_MEMO: 'priceDesignCashMemo',
  INVOICE: 'priceDesignInvoice',
};
export const DOCUMENT_PRICE_COLUMNS: Record<string, string> = {
  CV_RESUME: 'priceDocCvResume',
  BIODATA: 'priceDocBiodata',
  LEGAL_DEED: 'priceDocLegalDeed',
  AFFIDAVIT: 'priceDocAffidavit',
  GENERAL_TYPING: 'priceDocGeneralTyping',
  GOVT_FORM: 'priceDocGovtForm',
};

export type ConfigRow = Record<string, any> | null | undefined;

const positive = (v: unknown, fallback: number): number => {
  // Config prices are Decimal in the DB; normalize to exact 2dp taka.
  const n = money(v as any);
  return n > 0 ? n : fallback;
};

export interface ResolvedAppConfig {
  bwPrice: number;
  colorPrice: number;
  photo4RPrice: number;
  visitingCard100: number;
  paperThreshold: number;
  designPrices: Record<string, number>;
  documentPrices: Record<string, number>;
  services: Record<ServiceName, boolean>;
  banner: { title: string; text: string; active: boolean };
}

/** Normalize a (possibly missing/partial) Config row into the full
 *  contract, falling back to env-seeded defaults per field. */
export function resolveAppConfig(row: ConfigRow): ResolvedAppConfig {
  const designPrices: Record<string, number> = {};
  for (const svc of DESIGN_SERVICES) {
    designPrices[svc] = positive(
      row?.[DESIGN_PRICE_COLUMNS[svc]],
      envDesignBase(svc),
    );
  }
  const documentPrices: Record<string, number> = {};
  for (const doc of DOCUMENT_TYPES) {
    documentPrices[doc] = positive(
      row?.[DOCUMENT_PRICE_COLUMNS[doc]],
      envDocumentBase(doc),
    );
  }
  const services = {} as Record<ServiceName, boolean>;
  for (const name of SERVICE_NAMES) {
    const v = row?.[SERVICE_COLUMNS[name]];
    services[name] = typeof v === 'boolean' ? v : SERVICE_DEFAULTS[name];
  }
  const threshold = Number(row?.paperThreshold);
  return {
    bwPrice: positive(row?.bwPrice, positive(process.env.PRICE_BW, 2)),
    colorPrice: positive(row?.colorPrice, positive(process.env.PRICE_COLOR, 5)),
    photo4RPrice: positive(row?.photo4RPrice, 20),
    visitingCard100: positive(
      row?.visitingCard100,
      mulQty(designPrices.VISITING_CARD, 100),
    ),
    paperThreshold:
      Number.isFinite(threshold) && threshold >= 0 && threshold <= 100
        ? Math.floor(threshold)
        : 5,
    designPrices,
    documentPrices,
    services,
    banner: {
      title: typeof row?.bannerTitle === 'string' ? row.bannerTitle : '',
      text: typeof row?.bannerText === 'string' ? row.bannerText : '',
      active: row?.bannerActive === true,
    },
  };
}

/** Flat Config-row data used to seed the row on first creation
 *  (env values become DB values exactly once). */
export function seedConfigData(): Record<string, unknown> {
  const r = resolveAppConfig(null);
  const data: Record<string, unknown> = {
    bwPrice: r.bwPrice,
    colorPrice: r.colorPrice,
    photo4RPrice: r.photo4RPrice,
    visitingCard100: r.visitingCard100,
    paperThreshold: r.paperThreshold,
    bannerTitle: '',
    bannerText: '',
    bannerActive: false,
  };
  for (const svc of DESIGN_SERVICES)
    data[DESIGN_PRICE_COLUMNS[svc]] = r.designPrices[svc];
  for (const doc of DOCUMENT_TYPES)
    data[DOCUMENT_PRICE_COLUMNS[doc]] = r.documentPrices[doc];
  for (const name of SERVICE_NAMES)
    data[SERVICE_COLUMNS[name]] = r.services[name];
  return data;
}

interface PrismaLike {
  config: { findFirst(args?: any): Promise<any> };
  kiosk?: { findUnique(args: any): Promise<any> };
}

/** Read the Config row; null when the DB is unreachable (DISPLAY
 *  callers then use env-seeded defaults — suit still defaults OFF). */
export async function loadConfigRow(prisma: PrismaLike): Promise<ConfigRow> {
  try {
    return await prisma.config.findFirst({ orderBy: { id: 'asc' } });
  } catch {
    return null;
  }
}

/** Order/payment path: DB error = 503 retryable, never default
 *  prices / service-ON. A missing row (never configured) is not an
 *  error: the seed defaults are the intended initial state. */
export async function loadConfigRowStrict(
  prisma: PrismaLike,
): Promise<ConfigRow> {
  try {
    return await prisma.config.findFirst({ orderBy: { id: 'asc' } });
  } catch {
    throw configUnavailable();
  }
}

/**
 * DISPLAY config, with one shop's price overrides applied when
 * `kioskDeviceId` is given (deviceId or kiosk uuid). Unknown shop /
 * unreachable DB falls back to global prices. Never use this to
 * price a new order — use loadAppConfigStrict / assertServiceEnabled.
 */
export async function loadAppConfig(
  prisma: PrismaLike,
  kioskDeviceId?: string | null,
): Promise<ResolvedAppConfig> {
  const [row, shop] = await Promise.all([
    loadConfigRow(prisma),
    loadShopSettings(prisma, kioskDeviceId),
  ]);
  return applyPriceOverrides(resolveAppConfig(row), shop?.priceOverrides);
}

/**
 * Order-pricing config (reprint / reprice paths): same resolution as
 * loadAppConfig but FAIL-CLOSED — DB error on the Config row or the
 * shop row throws 503 CONFIG_UNAVAILABLE instead of default prices.
 */
export async function loadAppConfigStrict(
  prisma: PrismaLike,
  kioskDeviceId?: string | null,
): Promise<ResolvedAppConfig> {
  const [row, shop] = await Promise.all([
    loadConfigRowStrict(prisma),
    loadShopSettingsStrict(prisma, kioskDeviceId),
  ]);
  return applyPriceOverrides(resolveAppConfig(row), shop?.priceOverrides);
}

const SERVICE_LABELS: Record<ServiceName, string> = {
  photo: 'Photo studio',
  upload: 'File upload print',
  design: 'Design studio',
  document: 'Document service',
  templates: 'Template library',
  suit: 'Suit change',
};

/**
 * Lock gate for paths that don't go through assertServiceEnabled
 * (reprint order creation, payment init): 403 SHOP_LOCKED when the
 * admin locked the whole shop, 403 FEATURE_LOCKED when this feature
 * is locked for the shop. FAIL-CLOSED: a DB error reading the shop
 * row throws 503 CONFIG_UNAVAILABLE (a locked shop must not sell
 * during a transient outage). Unknown shop = no lock found, so the
 * caller's own kiosk validation decides.
 */
/** A shop that has never connected cannot print: take no money for it. */
function assertShopConnected(shop: { neverConnected?: boolean }): void {
  if (!shop.neverConnected) return;
  throw new ForbiddenException({
    code: 'SHOP_NOT_CONNECTED',
    message: 'এই দোকান এখনো চালু হয়নি — অর্ডার নেওয়া যাচ্ছে না।',
  });
}

export async function assertShopOrderAllowed(
  prisma: PrismaLike,
  kioskDeviceId?: string | null,
  feature?: string,
): Promise<void> {
  const shop = await loadShopSettingsStrict(prisma, kioskDeviceId);
  if (!shop) return;
  assertShopConnected(shop);
  if (feature) assertFeatureNotLocked(shop.locks, feature);
  else assertShopNotLocked(shop.locks);
}

/**
 * Gate for order creation: 403 SHOP_LOCKED / FEATURE_LOCKED when the
 * admin locked this shop (or this feature for this shop), else 403
 * SERVICE_DISABLED when the service is switched off globally.
 * Returns the resolved (shop-priced) config so the caller can price
 * from the same row without a second query.
 */
export async function assertServiceEnabled(
  prisma: PrismaLike,
  service: ServiceName,
  kioskDeviceId?: string | null,
): Promise<ResolvedAppConfig> {
  // FAIL-CLOSED: DB error on prices/switches/locks = 503 retryable,
  // never default-price / service-ON / unlocked.
  const [row, shop] = await Promise.all([
    loadConfigRowStrict(prisma),
    loadShopSettingsStrict(prisma, kioskDeviceId),
  ]);
  if (shop) {
    assertFeatureNotLocked(shop.locks, service);
    assertShopConnected(shop);
  }
  const config = applyPriceOverrides(
    resolveAppConfig(row),
    shop?.priceOverrides,
  );
  if (!config.services[service]) {
    throw new ForbiddenException({
      code: 'SERVICE_DISABLED',
      service,
      message: `${SERVICE_LABELS[service]} service is currently off. Please ask the shop counter.`,
    });
  }
  return config;
}

/** A suit request is any suitType other than empty/'none'. */
export function isSuitRequested(suitType: unknown): boolean {
  const v = String(suitType ?? '')
    .trim()
    .toLowerCase();
  return v !== '' && v !== 'none';
}
