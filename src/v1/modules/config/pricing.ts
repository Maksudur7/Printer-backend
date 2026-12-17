import {
  PHOTO_PRESETS,
  STUDIO_PRICE_MULTIPLIERS,
  resolvePhotoOrderSettings,
  studioUnitPrice,
} from '../photo-studio/studio-pricing';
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
  bwPrice?: number | null;
  colorPrice?: number | null;
  photo4RPrice?: number | null;
  updatedAt?: Date | string | null;
}

const positive = (v: unknown, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export function buildPricingTable(config: PricingConfigLike | null | undefined) {
  // Same fallbacks the charging code uses when Config is missing/invalid.
  const bwPerPage = positive(config?.bwPrice, 2);
  const colorPerPage = positive(config?.colorPrice, 5);
  const photoBase4R = positive(config?.photo4RPrice, 20);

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
      unitPrice: designChargedUnitPrice(serviceType),
      doubleSideUnitPrice: designChargedUnitPrice(serviceType, true),
      paperSize: normalizeDesignPaper(serviceType),
      minQuantity,
      minTotal: designChargedTotal(serviceType, minQuantity).totalAmount,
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
      unitPricePerPage: documentTotal(docType, 1, 1, false).unitPrice,
      colorUnitPricePerPage: documentTotal(docType, 1, 1, true).unitPrice,
    };
  }

  return {
    currency: 'BDT',
    updatedAt: config?.updatedAt ?? null,
    print: { bwPerPage, colorPerPage },
    photo: { base4RPrice: photoBase4R, presets: photoPresets },
    design,
    document,
  };
}

export type PricingTable = ReturnType<typeof buildPricingTable>;
