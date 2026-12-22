"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildPricingTable = buildPricingTable;
const studio_pricing_1 = require("../photo-studio/studio-pricing");
const app_config_1 = require("./app-config");
const shop_config_1 = require("./shop-config");
const design_pricing_1 = require("../design-studio/design-pricing");
function buildPricingTable(config, shopOverrides) {
    const resolved = (0, shop_config_1.applyPriceOverrides)((0, app_config_1.resolveAppConfig)(config), shopOverrides);
    const bwPerPage = resolved.bwPrice;
    const colorPerPage = resolved.colorPrice;
    const photoBase4R = resolved.photo4RPrice;
    const photoPresets = {};
    for (const preset of studio_pricing_1.PHOTO_PRESETS) {
        const settings = (0, studio_pricing_1.resolvePhotoOrderSettings)({ preset });
        photoPresets[preset] = {
            preset,
            unitPrice: (0, studio_pricing_1.studioUnitPrice)(photoBase4R, preset, settings.sheetSize),
            multiplier: studio_pricing_1.STUDIO_PRICE_MULTIPLIERS[preset] ?? 1,
            sheetSize: settings.sheetSize,
            photoType: settings.photoType,
        };
    }
    const design = {};
    for (const serviceType of design_pricing_1.DESIGN_SERVICES) {
        const minQuantity = (0, design_pricing_1.designMinQuantity)(serviceType);
        design[serviceType] = {
            serviceType,
            unitPrice: (0, design_pricing_1.designChargedUnitPrice)(serviceType, false, resolved.designPrices[serviceType]),
            doubleSideUnitPrice: (0, design_pricing_1.designChargedUnitPrice)(serviceType, true, resolved.designPrices[serviceType]),
            paperSize: (0, design_pricing_1.normalizeDesignPaper)(serviceType),
            minQuantity,
            minTotal: (0, design_pricing_1.designChargedTotal)(serviceType, minQuantity, false, resolved.designPrices[serviceType]).totalAmount,
        };
    }
    const document = {};
    for (const docType of design_pricing_1.DOCUMENT_TYPES) {
        document[docType] = {
            docType,
            unitPricePerPage: (0, design_pricing_1.documentTotal)(docType, 1, 1, false, resolved.documentPrices[docType]).unitPrice,
            colorUnitPricePerPage: (0, design_pricing_1.documentTotal)(docType, 1, 1, true, resolved.documentPrices[docType]).unitPrice,
        };
    }
    return {
        currency: 'BDT',
        updatedAt: config?.updatedAt ?? null,
        print: { bwPerPage, colorPerPage },
        photo: { base4RPrice: photoBase4R, presets: photoPresets },
        design,
        document,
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
//# sourceMappingURL=pricing.js.map