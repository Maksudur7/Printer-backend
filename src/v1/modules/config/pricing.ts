import {
  PHOTO_PRESETS,
  STUDIO_PRICE_MULTIPLIERS,
  resolvePhotoOrderSettings,
  studioUnitPrice,
} from '../photo-studio/studio-pricing';
import { resolveAppConfig } from './app-config';
import {
  ShopPriceOverrides,
  applyPriceOverrides,
} from './shop-config';
import {
  DESIGN_SERVICES,
  DOCUMENT_TYPES,
  designChargedTotal,
  designChargedUnitPrice,
  designMinQuantity,
  documentTotal,
  normalizeDesignPaper,
} from '../design-studio/design-pricing';

/**
 * The one server price table the frontend displays. Every number here is
 * produced by the same functions the order flows charge with
 * (studioUnitPrice / designTotal / documentTotal / Config print rates),
 * so a displayed price cannot drift from the charged price. Client-sent
 * prices stay ignored everywhere.
 */
export interface PricingConfigLike {
  bwPrice?: number | { toNumber(): number } | null;
  colorPrice?: number | { toNumber(): number } | null;
  photo4RPrice?: number | { toNumber(): number } | null;
  updatedAt?: Date | string | null;
  [key: string]: unknown;
}

export function buildPricingTable(
  config: PricingConfigLike | null | undefined,
  shopOverrides?: ShopPriceOverrides | null,
) {
  // DB Config row is authoritative for every price (admin page);
  // env-seeded defaults only fill a missing row/field. A shop's own
  // price overrides (when the customer scanned that shop's QR) win
  // over the global row — same numbers its orders are charged with.
  const resolved = applyPriceOverrides(
    resolveAppConfig(config),
    shopOverrides,
  );
  const bwPerPage = resolved.bwPrice;
  const colorPerPage = resolved.colorPrice;
  const photoBase4R = resolved.photo4RPrice;

  const photoPresets: Record<string, {
    preset: string;
    unitPrice: number;
    multiplier: number;
    sheetSize: string;
    photoType: string;
  }> = {};
  for (const preset of PHOTO_PRESETS) {
    const settings = resolvePhotoOrderSettings({ preset });
    photoPresets[preset] = {
      preset,
      unitPrice: studioUnitPrice(photoBase4R, preset, settings.sheetSize),
      multiplier: STUDIO_PRICE_MULTIPLIERS[preset] ?? 1,
      sheetSize: settings.sheetSize,
      photoType: settings.photoType,
    };
  }

  const design: Record<string, {
    serviceType: string;
    unitPrice: number;
    doubleSideUnitPrice: number;
    paperSize: string;
    minQuantity: number;
    minTotal: number;
  }> = {};
  for (const serviceType of DESIGN_SERVICES) {
    const minQuantity = designMinQuantity(serviceType);
    design[serviceType] = {
      serviceType,
      unitPrice: designChargedUnitPrice(serviceType, false, resolved.designPrices[serviceType]),
      doubleSideUnitPrice: designChargedUnitPrice(serviceType, true, resolved.designPrices[serviceType]),
      paperSize: normalizeDesignPaper(serviceType),
      minQuantity,
      minTotal: designChargedTotal(serviceType, minQuantity, false, resolved.designPrices[serviceType]).totalAmount,
    };
  }

  const document: Record<string, {
    docType: string;
    unitPricePerPage: number;
    colorUnitPricePerPage: number;
  }> = {};
  for (const docType of DOCUMENT_TYPES) {
    document[docType] = {
      docType,
      unitPricePerPage: documentTotal(docType, 1, 1, false, resolved.documentPrices[docType]).unitPrice,
      colorUnitPricePerPage: documentTotal(docType, 1, 1, true, resolved.documentPrices[docType]).unitPrice,
    };
  }

  return {
    currency: 'BDT',
    updatedAt: config?.updatedAt ?? null,
    print: { bwPerPage, colorPerPage },
    photo: { base4RPrice: photoBase4R, presets: photoPresets },
    design,
    document,
    // Raw editable base prices for the admin price page (same values
    // the design/document tables above are derived from).
    basePrices: {
      bwPrice: bwPerPage,
      colorPrice: colorPerPage,
      photo4RPrice: photoBase4R,
      visitingCard100: resolved.visitingCard100,
      design: resolved.designPrices,
      document: resolved.documentPrices,
    },
    services: resolved.services,
    banner: resolved.banner,
  };
}

export type PricingTable = ReturnType<typeof buildPricingTable>;
