"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DOCUMENT_PRICE_COLUMNS = exports.DESIGN_PRICE_COLUMNS = exports.SERVICE_DEFAULTS = exports.SERVICE_COLUMNS = exports.SERVICE_NAMES = void 0;
exports.resolveAppConfig = resolveAppConfig;
exports.seedConfigData = seedConfigData;
exports.loadConfigRow = loadConfigRow;
exports.loadConfigRowStrict = loadConfigRowStrict;
exports.loadAppConfig = loadAppConfig;
exports.loadAppConfigStrict = loadAppConfigStrict;
exports.assertShopOrderAllowed = assertShopOrderAllowed;
exports.assertServiceEnabled = assertServiceEnabled;
exports.isSuitRequested = isSuitRequested;
const common_1 = require("@nestjs/common");
const design_pricing_1 = require("../design-studio/design-pricing");
const money_1 = require("../../common/money");
const shop_config_1 = require("./shop-config");
exports.SERVICE_NAMES = [
    'photo',
    'upload',
    'design',
    'document',
    'templates',
    'suit',
];
exports.SERVICE_COLUMNS = {
    photo: 'photoEnabled',
    upload: 'uploadEnabled',
    design: 'designEnabled',
    document: 'documentEnabled',
    templates: 'templatesEnabled',
    suit: 'suitEnabled',
};
exports.SERVICE_DEFAULTS = {
    photo: true,
    upload: true,
    design: true,
    document: true,
    templates: true,
    suit: false,
};
exports.DESIGN_PRICE_COLUMNS = {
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
exports.DOCUMENT_PRICE_COLUMNS = {
    CV_RESUME: 'priceDocCvResume',
    BIODATA: 'priceDocBiodata',
    LEGAL_DEED: 'priceDocLegalDeed',
    AFFIDAVIT: 'priceDocAffidavit',
    GENERAL_TYPING: 'priceDocGeneralTyping',
    GOVT_FORM: 'priceDocGovtForm',
};
const positive = (v, fallback) => {
    const n = (0, money_1.money)(v);
    return n > 0 ? n : fallback;
};
function resolveAppConfig(row) {
    const designPrices = {};
    for (const svc of design_pricing_1.DESIGN_SERVICES) {
        designPrices[svc] = positive(row?.[exports.DESIGN_PRICE_COLUMNS[svc]], (0, design_pricing_1.envDesignBase)(svc));
    }
    const documentPrices = {};
    for (const doc of design_pricing_1.DOCUMENT_TYPES) {
        documentPrices[doc] = positive(row?.[exports.DOCUMENT_PRICE_COLUMNS[doc]], (0, design_pricing_1.envDocumentBase)(doc));
    }
    const services = {};
    for (const name of exports.SERVICE_NAMES) {
        const v = row?.[exports.SERVICE_COLUMNS[name]];
        services[name] = typeof v === 'boolean' ? v : exports.SERVICE_DEFAULTS[name];
    }
    const threshold = Number(row?.paperThreshold);
    return {
        bwPrice: positive(row?.bwPrice, positive(process.env.PRICE_BW, 2)),
        colorPrice: positive(row?.colorPrice, positive(process.env.PRICE_COLOR, 5)),
        photo4RPrice: positive(row?.photo4RPrice, 20),
        visitingCard100: positive(row?.visitingCard100, (0, money_1.mulQty)(designPrices.VISITING_CARD, 100)),
        paperThreshold: Number.isFinite(threshold) && threshold >= 0 && threshold <= 100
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
function seedConfigData() {
    const r = resolveAppConfig(null);
    const data = {
        bwPrice: r.bwPrice,
        colorPrice: r.colorPrice,
        photo4RPrice: r.photo4RPrice,
        visitingCard100: r.visitingCard100,
        paperThreshold: r.paperThreshold,
        bannerTitle: '',
        bannerText: '',
        bannerActive: false,
    };
    for (const svc of design_pricing_1.DESIGN_SERVICES)
        data[exports.DESIGN_PRICE_COLUMNS[svc]] = r.designPrices[svc];
    for (const doc of design_pricing_1.DOCUMENT_TYPES)
        data[exports.DOCUMENT_PRICE_COLUMNS[doc]] = r.documentPrices[doc];
    for (const name of exports.SERVICE_NAMES)
        data[exports.SERVICE_COLUMNS[name]] = r.services[name];
    return data;
}
async function loadConfigRow(prisma) {
    try {
        return await prisma.config.findFirst({ orderBy: { id: 'asc' } });
    }
    catch {
        return null;
    }
}
async function loadConfigRowStrict(prisma) {
    try {
        return await prisma.config.findFirst({ orderBy: { id: 'asc' } });
    }
    catch {
        throw (0, shop_config_1.configUnavailable)();
    }
}
async function loadAppConfig(prisma, kioskDeviceId) {
    const [row, shop] = await Promise.all([
        loadConfigRow(prisma),
        (0, shop_config_1.loadShopSettings)(prisma, kioskDeviceId),
    ]);
    return (0, shop_config_1.applyPriceOverrides)(resolveAppConfig(row), shop?.priceOverrides);
}
async function loadAppConfigStrict(prisma, kioskDeviceId) {
    const [row, shop] = await Promise.all([
        loadConfigRowStrict(prisma),
        (0, shop_config_1.loadShopSettingsStrict)(prisma, kioskDeviceId),
    ]);
    return (0, shop_config_1.applyPriceOverrides)(resolveAppConfig(row), shop?.priceOverrides);
}
const SERVICE_LABELS = {
    photo: 'Photo studio',
    upload: 'File upload print',
    design: 'Design studio',
    document: 'Document service',
    templates: 'Template library',
    suit: 'Suit change',
};
function assertShopConnected(shop) {
    if (!shop.neverConnected)
        return;
    throw new common_1.ForbiddenException({
        code: 'SHOP_NOT_CONNECTED',
        message: 'এই দোকান এখনো চালু হয়নি — অর্ডার নেওয়া যাচ্ছে না।',
    });
}
async function assertShopOrderAllowed(prisma, kioskDeviceId, feature) {
    const shop = await (0, shop_config_1.loadShopSettingsStrict)(prisma, kioskDeviceId);
    if (!shop)
        return;
    assertShopConnected(shop);
    if (feature)
        (0, shop_config_1.assertFeatureNotLocked)(shop.locks, feature);
    else
        (0, shop_config_1.assertShopNotLocked)(shop.locks);
}
async function assertServiceEnabled(prisma, service, kioskDeviceId) {
    const [row, shop] = await Promise.all([
        loadConfigRowStrict(prisma),
        (0, shop_config_1.loadShopSettingsStrict)(prisma, kioskDeviceId),
    ]);
    if (shop) {
        (0, shop_config_1.assertFeatureNotLocked)(shop.locks, service);
        assertShopConnected(shop);
    }
    const config = (0, shop_config_1.applyPriceOverrides)(resolveAppConfig(row), shop?.priceOverrides);
    if (!config.services[service]) {
        throw new common_1.ForbiddenException({
            code: 'SERVICE_DISABLED',
            service,
            message: `${SERVICE_LABELS[service]} service is currently off. Please ask the shop counter.`,
        });
    }
    return config;
}
function isSuitRequested(suitType) {
    const v = String(suitType ?? '')
        .trim()
        .toLowerCase();
    return v !== '' && v !== 'none';
}
//# sourceMappingURL=app-config.js.map