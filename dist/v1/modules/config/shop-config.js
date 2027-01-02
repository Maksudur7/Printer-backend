"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRINTER_ROLES = exports.FEATURE_LOCK_KEYS = exports.NO_LOCKS = exports.LOCKABLE_FEATURES = exports.NEW_SHOP_COMMISSION = exports.DEFAULT_PAYMENT_METHODS = exports.SHOP_PAYMENT_METHODS = void 0;
exports.parsePriceOverrides = parsePriceOverrides;
exports.validatePriceOverrides = validatePriceOverrides;
exports.parsePaymentMethods = parsePaymentMethods;
exports.validatePaymentMethods = validatePaymentMethods;
exports.applyPriceOverrides = applyPriceOverrides;
exports.shopMethodFor = shopMethodFor;
exports.isPaymentMethodEnabled = isPaymentMethodEnabled;
exports.assertPaymentMethodEnabled = assertPaymentMethodEnabled;
exports.sanitizeSoftwareVersion = sanitizeSoftwareVersion;
exports.parseLockedFeatures = parseLockedFeatures;
exports.validateLockedFeatures = validateLockedFeatures;
exports.featureLocksObject = featureLocksObject;
exports.lockedFeaturesFromBody = lockedFeaturesFromBody;
exports.parseShopLocks = parseShopLocks;
exports.assertShopNotLocked = assertShopNotLocked;
exports.assertFeatureNotLocked = assertFeatureNotLocked;
exports.validatePrinterRole = validatePrinterRole;
exports.selectPrinterForRole = selectPrinterForRole;
exports.liveStatus = liveStatus;
exports.configUnavailable = configUnavailable;
exports.loadShopSettings = loadShopSettings;
exports.loadShopSettingsStrict = loadShopSettingsStrict;
const common_1 = require("@nestjs/common");
const design_pricing_1 = require("../design-studio/design-pricing");
const print_options_1 = require("./print-options");
const money_1 = require("../../common/money");
exports.SHOP_PAYMENT_METHODS = ['CASH', 'BKASH', 'NAGAD', 'CARD'];
exports.DEFAULT_PAYMENT_METHODS = [
    ...exports.SHOP_PAYMENT_METHODS,
];
const FLAT_PRICE_KEYS = ['bwPrice', 'colorPrice', 'photo4RPrice'];
const MAX_PRICE = 100000;
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const round2 = (n) => (0, money_1.money)(n);
function positivePrice(v) {
    if (typeof v !== 'number' && typeof v !== 'string')
        return null;
    if (typeof v === 'string' && v.trim() === '')
        return null;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 && n <= MAX_PRICE ? round2(n) : null;
}
function parsePriceOverrides(input) {
    const out = {};
    if (!isPlainObject(input))
        return out;
    for (const key of FLAT_PRICE_KEYS) {
        const price = positivePrice(input[key]);
        if (price !== null)
            out[key] = price;
    }
    const nested = (raw, allowed) => {
        if (!isPlainObject(raw))
            return undefined;
        const prices = {};
        for (const key of allowed) {
            const price = positivePrice(raw[key]);
            if (price !== null)
                prices[key] = price;
        }
        return Object.keys(prices).length ? prices : undefined;
    };
    const designPrices = nested(input.designPrices, design_pricing_1.DESIGN_SERVICES);
    if (designPrices)
        out.designPrices = designPrices;
    const documentPrices = nested(input.documentPrices, design_pricing_1.DOCUMENT_TYPES);
    if (documentPrices)
        out.documentPrices = documentPrices;
    return out;
}
function validatePriceOverrides(input) {
    if (input === null)
        return null;
    if (!isPlainObject(input)) {
        throw new common_1.BadRequestException('priceOverrides must be an object or null (null clears shop prices)');
    }
    const allowedTop = new Set([
        ...FLAT_PRICE_KEYS,
        'designPrices',
        'documentPrices',
    ]);
    for (const key of Object.keys(input)) {
        if (!allowedTop.has(key)) {
            throw new common_1.BadRequestException(`priceOverrides.${key} is not a recognised price field`);
        }
    }
    const price = (v, label) => {
        const parsed = positivePrice(v);
        if (parsed === null) {
            throw new common_1.BadRequestException(`${label} must be a number greater than 0 and at most ${MAX_PRICE}`);
        }
        return parsed;
    };
    const out = {};
    for (const key of FLAT_PRICE_KEYS) {
        if (input[key] !== undefined && input[key] !== null) {
            out[key] = price(input[key], `priceOverrides.${key}`);
        }
    }
    const nested = (raw, allowed, label) => {
        if (raw === undefined || raw === null)
            return undefined;
        if (!isPlainObject(raw)) {
            throw new common_1.BadRequestException(`priceOverrides.${label} must be an object`);
        }
        const prices = {};
        for (const [key, value] of Object.entries(raw)) {
            if (!allowed.includes(key)) {
                throw new common_1.BadRequestException(`priceOverrides.${label}.${key} is not a recognised type`);
            }
            if (value !== null)
                prices[key] = price(value, `priceOverrides.${label}.${key}`);
        }
        return Object.keys(prices).length ? prices : undefined;
    };
    const designPrices = nested(input.designPrices, design_pricing_1.DESIGN_SERVICES, 'designPrices');
    if (designPrices)
        out.designPrices = designPrices;
    const documentPrices = nested(input.documentPrices, design_pricing_1.DOCUMENT_TYPES, 'documentPrices');
    if (documentPrices)
        out.documentPrices = documentPrices;
    return out;
}
function parsePaymentMethods(input) {
    if (!Array.isArray(input))
        return [...exports.DEFAULT_PAYMENT_METHODS];
    const wanted = new Set(input.map((m) => String(m ?? '').trim().toUpperCase()));
    const methods = exports.SHOP_PAYMENT_METHODS.filter((m) => wanted.has(m));
    return methods.length ? [...methods] : [...exports.DEFAULT_PAYMENT_METHODS];
}
function validatePaymentMethods(input) {
    if (input === null)
        return null;
    if (!Array.isArray(input)) {
        throw new common_1.BadRequestException('paymentMethods must be an array (subset of CASH, BKASH, NAGAD, CARD) or null');
    }
    const wanted = new Set();
    for (const raw of input) {
        const method = String(raw ?? '').trim().toUpperCase();
        if (!exports.SHOP_PAYMENT_METHODS.includes(method)) {
            throw new common_1.BadRequestException(`paymentMethods contains unknown method "${String(raw)}" (allowed: CASH, BKASH, NAGAD, CARD)`);
        }
        wanted.add(method);
    }
    if (!wanted.size) {
        throw new common_1.BadRequestException('paymentMethods must enable at least one payment method');
    }
    return exports.SHOP_PAYMENT_METHODS.filter((m) => wanted.has(m));
}
function applyPriceOverrides(config, overrides) {
    const parsed = parsePriceOverrides(overrides);
    if (!Object.keys(parsed).length)
        return config;
    const designPrices = { ...config.designPrices, ...parsed.designPrices };
    return {
        ...config,
        bwPrice: parsed.bwPrice ?? config.bwPrice,
        colorPrice: parsed.colorPrice ?? config.colorPrice,
        photo4RPrice: parsed.photo4RPrice ?? config.photo4RPrice,
        visitingCard100: parsed.designPrices?.VISITING_CARD !== undefined
            ? (0, money_1.mulQty)(parsed.designPrices.VISITING_CARD, 100)
            : config.visitingCard100,
        designPrices,
        documentPrices: { ...config.documentPrices, ...parsed.documentPrices },
    };
}
function shopMethodFor(method) {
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
function isPaymentMethodEnabled(enabled, method) {
    const shopMethod = shopMethodFor(method);
    if (!shopMethod)
        return true;
    return parsePaymentMethods(enabled).includes(shopMethod);
}
function assertPaymentMethodEnabled(enabled, method) {
    const shopMethod = shopMethodFor(method);
    if (!shopMethod)
        return;
    const methods = parsePaymentMethods(enabled);
    if (!methods.includes(shopMethod)) {
        throw new common_1.BadRequestException({
            code: 'PAYMENT_METHOD_DISABLED',
            method: String(method ?? '').trim().toUpperCase(),
            shopMethod,
            paymentMethods: methods,
            message: `${shopMethod} payment is not available at this shop. Please use: ${methods.join(', ')}.`,
        });
    }
}
exports.NEW_SHOP_COMMISSION = 0;
function sanitizeSoftwareVersion(v) {
    if (typeof v !== 'string')
        return undefined;
    const cleaned = v.trim().slice(0, 64);
    return /^[A-Za-z0-9][A-Za-z0-9._+\- ]*$/.test(cleaned) ? cleaned : undefined;
}
exports.LOCKABLE_FEATURES = [
    'photo',
    'upload',
    'design',
    'document',
    'templates',
    'suit',
    'reprint',
];
const FEATURE_ALIASES = {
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
exports.NO_LOCKS = {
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
function parseLockedFeatures(input) {
    if (!Array.isArray(input))
        return [];
    const wanted = new Set();
    for (const raw of input) {
        const feature = FEATURE_ALIASES[String(raw ?? '').trim().toLowerCase()];
        if (feature)
            wanted.add(feature);
    }
    return exports.LOCKABLE_FEATURES.filter((f) => wanted.has(f));
}
function validateLockedFeatures(input) {
    if (input === null)
        return null;
    if (!Array.isArray(input)) {
        throw new common_1.BadRequestException(`lockedFeatures must be an array (subset of ${exports.LOCKABLE_FEATURES.join(', ')}) or null`);
    }
    const wanted = new Set();
    for (const raw of input) {
        const feature = FEATURE_ALIASES[String(raw ?? '').trim().toLowerCase()];
        if (!feature) {
            throw new common_1.BadRequestException(`lockedFeatures contains unknown feature "${String(raw)}" (allowed: ${exports.LOCKABLE_FEATURES.join(', ')})`);
        }
        wanted.add(feature);
    }
    return exports.LOCKABLE_FEATURES.filter((f) => wanted.has(f));
}
exports.FEATURE_LOCK_KEYS = [
    'photo',
    'upload',
    'design',
    'document',
    'template',
    'reprint',
    'suit',
];
function featureLocksObject(locked) {
    const set = new Set(locked || []);
    const out = {};
    for (const key of exports.FEATURE_LOCK_KEYS) {
        out[key] = set.has(key === 'template' ? 'templates' : key);
    }
    return out;
}
function lockedFeaturesFromBody(body) {
    const hasArray = body?.lockedFeatures !== undefined;
    const hasObject = body?.featureLocks !== undefined;
    if (!hasArray && !hasObject)
        return undefined;
    const set = new Set(hasArray ? validateLockedFeatures(body.lockedFeatures) || [] : []);
    if (hasObject) {
        if (body.featureLocks === null) {
            if (!hasArray)
                return null;
        }
        else {
            if (!isPlainObject(body.featureLocks)) {
                throw new common_1.BadRequestException('featureLocks must be an object like { photo: true, upload: false }');
            }
            for (const [key, value] of Object.entries(body.featureLocks)) {
                const feature = FEATURE_ALIASES[key.trim().toLowerCase()];
                if (!feature) {
                    throw new common_1.BadRequestException(`featureLocks contains unknown feature "${key}" (allowed: photo, upload, design, document, template, reprint, suit)`);
                }
                if (typeof value !== 'boolean') {
                    throw new common_1.BadRequestException(`featureLocks.${key} must be true or false`);
                }
                if (value)
                    set.add(feature);
                else
                    set.delete(feature);
            }
        }
    }
    return exports.LOCKABLE_FEATURES.filter((f) => set.has(f));
}
function parseShopLocks(kiosk) {
    if (!kiosk)
        return { ...exports.NO_LOCKS, lockedFeatures: [], featureLocks: featureLocksObject([]) };
    const lockedFeatures = parseLockedFeatures(kiosk.lockedFeatures);
    return {
        shopLocked: kiosk.shopLocked === true || !!kiosk.deletedAt,
        ...(kiosk.deletedAt ? { removed: true } : {}),
        lockedFeatures,
        featureLocks: featureLocksObject(lockedFeatures),
        priceEditLocked: kiosk.priceEditLocked === true,
        paymentEditLocked: kiosk.paymentEditLocked === true,
    };
}
function assertShopNotLocked(locks) {
    if (locks?.removed) {
        throw new common_1.ForbiddenException({
            code: 'SHOP_REMOVED',
            message: 'This shop has been closed. Please use another shop.',
        });
    }
    if (locks?.shopLocked) {
        throw new common_1.ForbiddenException({
            code: 'SHOP_LOCKED',
            message: 'This shop is temporarily locked by the admin. Please contact support.',
        });
    }
}
function assertFeatureNotLocked(locks, feature) {
    assertShopNotLocked(locks);
    if (locks?.lockedFeatures.includes(feature)) {
        throw new common_1.ForbiddenException({
            code: 'FEATURE_LOCKED',
            service: feature,
            message: `This service is locked for this shop by the admin. Please ask the shop counter.`,
        });
    }
}
exports.PRINTER_ROLES = [
    'auto',
    'general',
    'photo',
    'upload',
    'document',
    'design',
    'template',
    'bw',
    'color',
];
function validatePrinterRole(input) {
    if (input === null)
        return null;
    const role = String(input ?? '').trim().toLowerCase();
    if (!exports.PRINTER_ROLES.includes(role)) {
        throw new common_1.BadRequestException(`role must be one of ${exports.PRINTER_ROLES.map((r) => r.toUpperCase()).join(', ')} or null`);
    }
    return role;
}
function selectPrinterForRole(printers, role, isColor) {
    const usable = (printers || []).filter((p) => p && p.isActive !== false);
    if (!usable.length)
        return null;
    const capable = usable.filter((p) => isColor === undefined ? true
        : isColor ? p.supportsColor === true : p.supportsBW !== false);
    const active = capable.length ? capable : usable;
    const byRole = (wanted) => active.find((p) => String(p.role ?? '').trim().toLowerCase() === wanted);
    const wanted = String(role ?? '').trim().toLowerCase();
    if (wanted && wanted !== 'auto' && wanted !== 'general') {
        const exact = byRole(wanted);
        if (exact)
            return exact;
        const byColour = byRole(isColor ? 'color' : 'bw');
        if (byColour)
            return byColour;
    }
    return (byRole('general') ||
        byRole('auto') ||
        active.find((p) => p.isDefault) ||
        active.find((p) => p.agentDefault) ||
        active[0]);
}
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
const SHOP_SILENT_AFTER_MS = 3 * 60_000;
function liveStatus(kiosk) {
    if (kiosk.status === 'OFFLINE' || kiosk.status === 'MAINTENANCE')
        return kiosk.status;
    const heard = kiosk.lastHeartbeat ? new Date(kiosk.lastHeartbeat).getTime() : 0;
    return Date.now() - heard < SHOP_SILENT_AFTER_MS ? kiosk.status : 'OFFLINE';
}
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function configUnavailable() {
    return new common_1.ServiceUnavailableException({
        code: 'CONFIG_UNAVAILABLE',
        retryable: true,
        message: 'Shop configuration could not be loaded. Please retry in a moment.',
    });
}
async function loadShopSettingsInternal(prisma, kioskDeviceId, strict) {
    const rawId = String(kioskDeviceId ?? '').trim();
    if (!rawId)
        return null;
    if (!prisma?.kiosk?.findUnique) {
        if (strict)
            throw configUnavailable();
        return null;
    }
    let kiosk;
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
    }
    catch {
        if (strict)
            throw configUnavailable();
        return null;
    }
    if (!kiosk)
        return null;
    const printerRoles = {};
    let printOptions = null;
    if (kiosk.id && prisma.printer?.findMany) {
        const printers = await prisma.printer
            .findMany({
            where: { kioskId: kiosk.id, isActive: true },
            select: { role: true, windowsName: true, supportsColor: true,
                paperSizes: true, capabilities: true },
        })
            .catch(() => []);
        printOptions = (0, print_options_1.printOptionsFrom)(printers);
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
async function loadShopSettings(prisma, kioskDeviceId) {
    return loadShopSettingsInternal(prisma, kioskDeviceId, false);
}
async function loadShopSettingsStrict(prisma, kioskDeviceId) {
    return loadShopSettingsInternal(prisma, kioskDeviceId, true);
}
//# sourceMappingURL=shop-config.js.map