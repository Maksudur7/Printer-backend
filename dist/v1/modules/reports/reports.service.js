"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const phone_util_1 = require("../../common/utils/phone.util");
const reports_util_1 = require("./reports.util");
const shop_config_1 = require("../config/shop-config");
let ReportsService = class ReportsService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    get db() {
        return this.prisma;
    }
    async scopeKiosk(req, requested) {
        if (req?.kiosk?.deviceId) {
            if (requested &&
                requested !== req.kiosk.deviceId &&
                requested !== req.kiosk.id) {
                throw new common_1.ForbiddenException('Kiosk can only access its own data');
            }
            return req.kiosk.deviceId;
        }
        if (!requested)
            return undefined;
        const kiosk = (await this.db.kiosk.findUnique({ where: { deviceId: requested } })) ||
            (await this.db.kiosk
                .findUnique({ where: { id: requested } })
                .catch(() => null));
        if (!kiosk)
            throw new common_1.NotFoundException(`Kiosk "${requested}" not found`);
        return kiosk.deviceId;
    }
    async dayEnd(req, dateRaw, kioskIdRaw) {
        const date = dateRaw?.trim() || (0, reports_util_1.dhakaToday)();
        let range;
        try {
            range = (0, reports_util_1.dhakaDayRange)(date);
        }
        catch (err) {
            throw new common_1.BadRequestException(err.message);
        }
        const kioskId = await this.scopeKiosk(req, kioskIdRaw?.trim() || undefined);
        const kiosks = await this.db.kiosk.findMany({
            where: kioskId ? { deviceId: kioskId } : {},
            select: { deviceId: true, name: true, commissionRate: true, deletedAt: true },
        });
        const rawPayments = await this.db.payment.findMany({
            where: {
                status: 'SETTLED',
                OR: [
                    { settledAt: { gte: range.start, lt: range.end } },
                    {
                        settledAt: null,
                        createdAt: { gte: range.start, lt: range.end },
                    },
                ],
                amount: { gt: 0 },
                order: {
                    paymentStatus: 'COMPLETED',
                    ...(kioskId ? { kioskId } : {}),
                },
            },
            include: {
                order: {
                    select: { kioskId: true, serviceType: true, paymentStatus: true, paidAmount: true },
                },
            },
            orderBy: { settledAt: 'asc' },
        });
        const seenOrders = new Set();
        const payments = (rawPayments || []).filter((p) => {
            if (!(Number(p.amount) > 0))
                return false;
            if (String(p.transactionId || '').startsWith('CASH-INTENT-'))
                return false;
            if (p.order?.paymentStatus && p.order.paymentStatus !== 'COMPLETED')
                return false;
            if (seenOrders.has(p.orderId))
                return false;
            seenOrders.add(p.orderId);
            return true;
        });
        const ordersCreated = await this.db.order.findMany({
            where: {
                createdAt: { gte: range.start, lt: range.end },
                ...(kioskId ? { kioskId } : {}),
            },
            select: { kioskId: true, serviceType: true, printStatus: true },
        });
        const byKioskPayments = new Map();
        for (const p of payments) {
            const key = p.order?.kioskId || 'unknown';
            const list = byKioskPayments.get(key) || [];
            list.push({
                amount: Number(p.order?.paidAmount) > 0 ? p.order.paidAmount : p.amount,
                method: p.method,
                orderId: p.orderId,
                kioskId: key,
                serviceType: p.order?.serviceType,
                commissionRate: p.commissionRate,
            });
            byKioskPayments.set(key, list);
        }
        const rateOf = (deviceId) => {
            const k = kiosks.find((x) => x.deviceId === deviceId);
            const rate = (0, reports_util_1.round2)(k?.commissionRate ?? 15);
            return rate >= 0 && rate <= 100 ? rate : 15;
        };
        const deviceIds = new Set([
            ...kiosks
                .filter((k) => kioskId || !k.deletedAt)
                .map((k) => k.deviceId),
            ...ordersCreated.map((o) => o.kioskId),
            ...byKioskPayments.keys(),
        ]);
        const perKiosk = [...deviceIds].map((deviceId) => ({
            ...(0, reports_util_1.summarizeDayEnd)(byKioskPayments.get(deviceId) || [], rateOf(deviceId), deviceId),
            kioskName: kiosks.find((k) => k.deviceId === deviceId)?.name ?? null,
            ordersCreated: ordersCreated.filter((o) => o.kioskId === deviceId)
                .length,
        }));
        const totals = (0, reports_util_1.mergeDayEnd)(perKiosk);
        return {
            date,
            timezone: 'Asia/Dhaka',
            currency: 'BDT',
            ordersCreated: ordersCreated.length,
            ...totals,
            kioskId: kioskId ?? null,
            perKiosk,
        };
    }
    async jobHistory(req, query) {
        const kioskId = await this.scopeKiosk(req, query.kioskId?.trim() || undefined);
        const page = Math.max(1, Math.floor(Number(query.page)) || 1);
        const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit)) || 20));
        const where = {};
        if (kioskId)
            where.kioskId = kioskId;
        if (query.serviceType)
            where.serviceType = query.serviceType;
        const fileName = query.fileName?.trim();
        if (fileName)
            where.fileName = { contains: fileName, mode: 'insensitive' };
        if (query.status === 'STUCK') {
            where.AND = [(0, reports_util_1.stuckOrders)()];
        }
        else if (query.status) {
            if (!Object.values(client_1.PrintStatus).includes(query.status))
                throw new common_1.BadRequestException('Unknown status');
            where.printStatus = query.status;
        }
        try {
            if (query.date) {
                const { start, end } = (0, reports_util_1.dhakaDayRange)(query.date);
                where.createdAt = { gte: start, lt: end };
            }
            else if (query.from || query.to) {
                where.createdAt = {};
                if (query.from)
                    where.createdAt.gte = (0, reports_util_1.dhakaDayRange)(query.from).start;
                if (query.to)
                    where.createdAt.lt = (0, reports_util_1.dhakaDayRange)(query.to).end;
            }
        }
        catch (err) {
            throw new common_1.BadRequestException(err.message);
        }
        const orderNumber = /^#?(\d{1,9})$/.exec(query.token?.trim() ?? '')?.[1];
        if (orderNumber) {
            where.orderNumber = Number(orderNumber);
        }
        else if (query.token?.trim()) {
            const token = query.token.trim().toUpperCase();
            let orderId = null;
            for (const model of [
                'photoJob',
                'designJob',
                'documentJob',
                'templateJob',
            ]) {
                const job = await this.db[model]
                    ?.findUnique({ where: { token }, select: { orderId: true } })
                    .catch(() => null);
                if (job?.orderId) {
                    orderId = job.orderId;
                    break;
                }
            }
            where.id = orderId ?? '__no_such_order__';
        }
        if (query.phone?.trim()) {
            let phone = query.phone.trim();
            try {
                phone = (0, phone_util_1.normalizeBdPhoneNumber)(phone);
            }
            catch {
            }
            where.OR = [
                { customer: { phone } },
                { userPhone: { contains: phone.replace(/\D/g, '') || phone } },
            ];
        }
        const [total, orders] = await Promise.all([
            this.db.order.count({ where }),
            this.db.order.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    customer: { select: { name: true, phone: true } },
                    kiosk: { select: { name: true, contactPhone: true } },
                    photoJob: { select: { token: true, status: true } },
                    designJob: { select: { token: true, status: true } },
                    documentJob: { select: { token: true, status: true } },
                    templateJob: { select: { token: true, status: true } },
                },
            }),
        ]);
        const data = orders.map((o) => {
            const job = o.photoJob || o.designJob || o.documentJob || o.templateJob;
            return {
                orderId: o.id,
                orderNumber: o.orderNumber,
                token: job?.token ?? null,
                jobStatus: job?.status ?? null,
                serviceType: o.serviceType,
                kioskId: o.kioskId,
                kioskName: o.kiosk?.name ?? null,
                kioskPhone: o.kiosk?.contactPhone ?? null,
                fileName: o.fileName ?? null,
                customerName: o.customer?.name ?? null,
                phone: o.customer?.phone ?? o.userPhone ?? null,
                totalAmount: o.totalAmount,
                paidAmount: o.paidAmount,
                paymentStatus: o.paymentStatus,
                printStatus: o.printStatus,
                pageCount: o.pageCount,
                copyCount: o.copyCount,
                paperSize: o.paperSize,
                isColor: o.isColor,
                createdAt: o.createdAt,
            };
        });
        return {
            data,
            total,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        };
    }
    async shopUsage(deviceId) {
        const onlyShop = deviceId ? { kioskId: deviceId } : {};
        const date = (0, reports_util_1.dhakaToday)();
        const { start, end } = (0, reports_util_1.dhakaDayRange)(date);
        const today = { createdAt: { gte: start, lt: end } };
        const group = (model, args) => (this.db[model]?.groupBy
            ? this.db[model].groupBy(args)
            : Promise.resolve([])).catch(() => []);
        const [kiosks, ordersByService, ordersTodayByService, revenueTodayRows, reprints, reprintsToday, docJobs, docJobsToday,] = await Promise.all([
            this.db.kiosk.findMany({
                where: deviceId ? { deviceId } : { deletedAt: null },
                select: {
                    deviceId: true,
                    name: true,
                    status: true,
                    lastHeartbeat: true,
                    softwareVersion: true,
                    priceOverrides: true,
                    paymentMethods: true,
                    shopLocked: true,
                    lockedFeatures: true,
                    priceEditLocked: true,
                    paymentEditLocked: true,
                },
                orderBy: { createdAt: 'asc' },
            }),
            group('order', {
                by: ['kioskId', 'serviceType'],
                where: onlyShop,
                _count: { _all: true },
                _max: { createdAt: true },
            }),
            group('order', {
                by: ['kioskId', 'serviceType'],
                where: { ...today, ...onlyShop },
                _count: { _all: true },
            }),
            group('order', {
                by: ['kioskId'],
                where: { ...today, ...onlyShop, paymentStatus: 'COMPLETED' },
                _sum: { paidAmount: true },
            }),
            group('reprintLog', {
                by: ['kioskId'],
                where: onlyShop,
                _count: { _all: true },
                _max: { createdAt: true },
            }),
            group('reprintLog', {
                by: ['kioskId'],
                where: { ...today, ...onlyShop },
                _count: { _all: true },
            }),
            group('documentJob', {
                by: ['kioskId', 'docType'],
                where: onlyShop,
                _count: { _all: true },
                _max: { createdAt: true },
            }),
            group('documentJob', {
                by: ['kioskId', 'docType'],
                where: { ...today, ...onlyShop },
                _count: { _all: true },
            }),
        ]);
        const FEATURE_BY_SERVICE = {
            PHOTO_STUDIO: 'photo',
            GENERAL_PRINT: 'upload',
            DESIGN_STUDIO: 'design',
            TEMPLATE_STUDIO: 'template',
            DOCUMENT_SERVICE: 'document',
        };
        const CV_LEGAL_TYPES = new Set([
            'CV_RESUME',
            'BIODATA',
            'LEGAL_DEED',
            'AFFIDAVIT',
        ]);
        const emptyFeature = () => ({
            count: 0,
            todayCount: 0,
            lastUsedAt: null,
        });
        const shops = new Map();
        for (const k of kiosks) {
            const overrides = (0, shop_config_1.parsePriceOverrides)(k.priceOverrides);
            shops.set(k.deviceId, {
                deviceId: k.deviceId,
                name: k.name ?? null,
                status: (0, shop_config_1.liveStatus)(k),
                lastHeartbeat: k.lastHeartbeat ?? null,
                softwareVersion: k.softwareVersion ?? null,
                priceOverrides: Object.keys(overrides).length ? overrides : null,
                paymentMethods: (0, shop_config_1.parsePaymentMethods)(k.paymentMethods),
                locks: (0, shop_config_1.parseShopLocks)(k),
                ordersToday: 0,
                totalOrders: 0,
                revenueToday: 0,
                features: {
                    photo: emptyFeature(),
                    upload: emptyFeature(),
                    design: emptyFeature(),
                    template: emptyFeature(),
                    document: emptyFeature(),
                    cvLegal: emptyFeature(),
                    reprint: emptyFeature(),
                },
            });
        }
        const shopOf = (deviceId) => {
            if (!shops.has(deviceId)) {
                shops.set(deviceId, {
                    deviceId,
                    name: null,
                    status: null,
                    lastHeartbeat: null,
                    softwareVersion: null,
                    priceOverrides: null,
                    paymentMethods: (0, shop_config_1.parsePaymentMethods)(null),
                    locks: (0, shop_config_1.parseShopLocks)(null),
                    ordersToday: 0,
                    totalOrders: 0,
                    revenueToday: 0,
                    features: {
                        photo: emptyFeature(),
                        upload: emptyFeature(),
                        design: emptyFeature(),
                        template: emptyFeature(),
                        document: emptyFeature(),
                        cvLegal: emptyFeature(),
                        reprint: emptyFeature(),
                    },
                });
            }
            return shops.get(deviceId);
        };
        const bumpLastUsed = (feature, at) => {
            if (!at)
                return;
            if (!feature.lastUsedAt ||
                new Date(at).getTime() > new Date(feature.lastUsedAt).getTime()) {
                feature.lastUsedAt = at;
            }
        };
        for (const row of ordersByService) {
            const shop = shopOf(row.kioskId);
            const count = row._count?._all ?? 0;
            shop.totalOrders += count;
            const feature = FEATURE_BY_SERVICE[row.serviceType];
            if (feature) {
                shop.features[feature].count += count;
                bumpLastUsed(shop.features[feature], row._max?.createdAt);
            }
        }
        for (const row of ordersTodayByService) {
            const shop = shopOf(row.kioskId);
            const count = row._count?._all ?? 0;
            shop.ordersToday += count;
            const feature = FEATURE_BY_SERVICE[row.serviceType];
            if (feature)
                shop.features[feature].todayCount += count;
        }
        for (const row of revenueTodayRows) {
            shopOf(row.kioskId).revenueToday = (0, reports_util_1.round2)(row._sum?.paidAmount ?? 0);
        }
        for (const row of reprints) {
            const feature = shopOf(row.kioskId).features.reprint;
            feature.count += row._count?._all ?? 0;
            bumpLastUsed(feature, row._max?.createdAt);
        }
        for (const row of reprintsToday) {
            shopOf(row.kioskId).features.reprint.todayCount +=
                row._count?._all ?? 0;
        }
        for (const row of docJobs) {
            if (!CV_LEGAL_TYPES.has(row.docType))
                continue;
            const feature = shopOf(row.kioskId).features.cvLegal;
            feature.count += row._count?._all ?? 0;
            bumpLastUsed(feature, row._max?.createdAt);
        }
        for (const row of docJobsToday) {
            if (!CV_LEGAL_TYPES.has(row.docType))
                continue;
            shopOf(row.kioskId).features.cvLegal.todayCount +=
                row._count?._all ?? 0;
        }
        return {
            date,
            timezone: 'Asia/Dhaka',
            currency: 'BDT',
            generatedAt: new Date(),
            shops: [...shops.values()],
        };
    }
    async queueEstimate(orderId) {
        const order = await this.db.order.findUnique({ where: { id: orderId } });
        if (!order)
            throw new common_1.NotFoundException(`Order ${orderId} not found`);
        const queued = await this.db.order.findMany({
            where: {
                kioskId: order.kioskId,
                paymentStatus: 'COMPLETED',
                printStatus: { in: ['QUEUED', 'PRINTING'] },
            },
            select: { id: true, pageCount: true, copyCount: true, createdAt: true },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
        const pages = (o) => Math.max(1, o.pageCount || 1) * Math.max(1, o.copyCount || 1);
        const idx = queued.findIndex((o) => o.id === order.id);
        const ahead = idx >= 0 ? queued.slice(0, idx) : queued;
        const pagesAhead = ahead.reduce((a, o) => a + pages(o), 0);
        const done = order.printStatus === 'COMPLETED';
        return {
            orderId: order.id,
            kioskId: order.kioskId,
            paymentStatus: order.paymentStatus,
            printStatus: order.printStatus,
            queueLength: queued.length,
            position: idx >= 0 ? idx + 1 : null,
            jobsAhead: done ? 0 : ahead.length,
            estMinutes: done ? 0 : (0, reports_util_1.estimateWaitMinutes)(ahead.length, pagesAhead),
        };
    }
};
exports.ReportsService = ReportsService;
exports.ReportsService = ReportsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ReportsService);
//# sourceMappingURL=reports.service.js.map