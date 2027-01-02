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
exports.ShopAccountsService = void 0;
exports.shopAccount = shopAccount;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const money_1 = require("../../common/money");
const reports_util_1 = require("./reports.util");
function shopAccount(taken, settled) {
    const total = (rows) => (0, money_1.addMoney)(...rows.map((r) => r.amount));
    const cash = total(taken.filter((r) => r.cash));
    const online = total(taken.filter((r) => !r.cash));
    const commission = (0, money_1.addMoney)(...taken.map((r) => (0, money_1.percentOf)(r.amount, r.rate)));
    const paidByShop = total(settled.filter((s) => s.direction === 'FROM_SHOP'));
    const paidToShop = total(settled.filter((s) => s.direction === 'TO_SHOP'));
    const due = (0, money_1.subMoney)(commission, online);
    return {
        orders: taken.reduce((n, r) => n + r.orders, 0),
        cash, online, commission, paidByShop, paidToShop,
        balance: (0, money_1.addMoney)((0, money_1.subMoney)(due, paidByShop), paidToShop),
    };
}
let ShopAccountsService = class ShopAccountsService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    taken(range) {
        const when = range
            ? client_1.Prisma.sql `WHERE t.at >= ${range.start} AND t.at < ${range.end}`
            : client_1.Prisma.empty;
        return this.prisma.$queryRaw `
      SELECT t."kioskId", t.cash, t.rate, SUM(t.amount) AS amount, COUNT(*)::int AS orders
      FROM (
        SELECT DISTINCT ON (o.id) o."kioskId", (p.method = 'CASH') AS cash,
               COALESCE(p."commissionRate", k."commissionRate") AS rate,
               o."paidAmount" AS amount,
               COALESCE(p."settledAt", p."createdAt") AS at
        FROM "Order" o
        JOIN "Payment" p ON p."orderId" = o.id AND p.status = 'SETTLED' AND p.amount > 0
        JOIN "Kiosk" k ON k."deviceId" = o."kioskId"
        WHERE o."paymentStatus" = 'COMPLETED'
        ORDER BY o.id, p."settledAt"
      ) t
      ${when}
      GROUP BY 1, 2, 3`;
    }
    async month(monthRaw, kioskId) {
        const month = monthRaw?.trim() || (0, reports_util_1.dhakaToday)().slice(0, 7);
        let range;
        try {
            range = (0, reports_util_1.dhakaMonthRange)(month);
        }
        catch (err) {
            throw new common_1.BadRequestException(err.message);
        }
        const [shops, taken] = await Promise.all([
            this.prisma.kiosk.findMany({
                where: kioskId ? { deviceId: kioskId } : {},
                select: { deviceId: true, name: true, deletedAt: true },
                orderBy: { createdAt: 'asc' },
            }),
            this.taken(range),
        ]);
        const perKiosk = shops
            .map((shop) => {
            const rows = taken.filter((r) => r.kioskId === shop.deviceId);
            const a = shopAccount(rows, []);
            const total = (0, money_1.addMoney)(a.cash, a.online);
            const cashOrders = rows.reduce((n, r) => n + (r.cash ? r.orders : 0), 0);
            return {
                kioskId: shop.deviceId, kioskName: shop.name, removed: !!shop.deletedAt,
                commissionRate: null, ordersPaid: a.orders, paymentsCount: a.orders,
                cashOrders, gatewayOrders: a.orders - cashOrders,
                cashCollected: a.cash, gatewayCollected: a.online, grossCollected: total,
                byMethod: {}, byService: {},
                commissionAmount: a.commission, shopShare: (0, money_1.subMoney)(total, a.commission),
                netSettlement: a.balance,
                shopDue: Math.max(0, a.balance), platformDueToShop: Math.max(0, -a.balance),
            };
        })
            .filter((shop) => !shop.removed || shop.ordersPaid > 0);
        return { month, timezone: 'Asia/Dhaka', currency: 'BDT', ...(0, reports_util_1.mergeDayEnd)(perKiosk), perKiosk };
    }
    async all() {
        const [shops, taken, settled] = await Promise.all([
            this.prisma.kiosk.findMany({
                select: { deviceId: true, name: true, commissionRate: true, deletedAt: true },
                orderBy: { createdAt: 'asc' },
            }),
            this.taken(),
            this.prisma.shopSettlement.findMany(),
        ]);
        return shops
            .map((shop) => ({
            kioskId: shop.deviceId, name: shop.name, commissionRate: shop.commissionRate,
            removed: !!shop.deletedAt,
            ...shopAccount(taken.filter((r) => r.kioskId === shop.deviceId), settled.filter((s) => s.kioskId === shop.deviceId)),
        }))
            .filter((shop) => !shop.removed || shop.balance !== 0);
    }
    settlements(kioskId) {
        return this.prisma.shopSettlement.findMany({
            where: kioskId ? { kioskId } : {}, orderBy: { createdAt: 'desc' }, take: 200,
        });
    }
    async record(body, recordedBy) {
        const amount = (0, money_1.money)(body?.amount);
        if (!(amount > 0) || amount > 10_000_000) {
            throw new common_1.BadRequestException('টাকার পরিমাণ ঠিক করে লিখুন');
        }
        if (!['FROM_SHOP', 'TO_SHOP'].includes(body?.direction)) {
            throw new common_1.BadRequestException('কে টাকা দিয়েছে, বেছে নিন');
        }
        if (!['CASH', 'BKASH', 'NAGAD', 'BANK'].includes(body?.method)) {
            throw new common_1.BadRequestException('কীভাবে টাকা দেওয়া হয়েছে, বেছে নিন');
        }
        const shop = await this.prisma.kiosk
            .findUnique({ where: { deviceId: String(body?.kioskId ?? '') } });
        if (!shop)
            throw new common_1.NotFoundException('দোকানটি পাওয়া যায়নি');
        const text = (v, max) => String(v ?? '').trim().slice(0, max) || null;
        return this.prisma.shopSettlement.create({
            data: {
                kioskId: shop.deviceId, direction: body.direction, amount, method: body.method,
                reference: text(body.reference, 100), note: text(body.note, 300),
                recordedBy: recordedBy ?? null,
            },
        });
    }
    async insights(daysRaw) {
        const days = Math.min(365, Math.max(1, Math.floor(Number(daysRaw)) || 30));
        const from = (0, reports_util_1.dhakaToday)(new Date(Date.now() - days * 86_400_000));
        const createdAt = { gte: (0, reports_util_1.dhakaDayRange)(from).start };
        const paid = { createdAt, paymentStatus: 'COMPLETED' };
        const [created, paidOrders, printed, stuck, money_, openIssues, issues, customers, returning, taken] = await Promise.all([
            this.prisma.order.count({ where: { createdAt } }),
            this.prisma.order.count({ where: paid }),
            this.prisma.order.count({ where: { ...paid, printStatus: 'COMPLETED' } }),
            this.prisma.order.count({ where: { createdAt, ...(0, reports_util_1.stuckOrders)() } }),
            this.prisma.order.aggregate({ where: paid, _sum: { paidAmount: true } }),
            this.prisma.orderIssue.count({ where: { status: 'OPEN' } }),
            this.prisma.orderIssue.count({ where: { createdAt } }),
            this.prisma.customer.count({ where: { orders: { some: paid } } }),
            this.prisma.$queryRaw `
          SELECT COUNT(*)::int AS n FROM (
            SELECT o."customerId" FROM "Order" o
            WHERE o."paymentStatus" = 'COMPLETED' AND o."customerId" IS NOT NULL
            GROUP BY 1
            HAVING MAX(o."createdAt") >= ${createdAt.gte}
               AND COUNT(DISTINCT DATE(o."createdAt" + INTERVAL '6 hours')) > 1
          ) c`,
            this.taken(),
        ]);
        return {
            days, from, created, paid: paidOrders, printed, stuck,
            sales: (0, money_1.money)(money_._sum.paidAmount ?? 0),
            commission: shopAccount(taken, []).commission,
            openIssues, issues, customers, returning: returning[0]?.n ?? 0,
        };
    }
};
exports.ShopAccountsService = ShopAccountsService;
exports.ShopAccountsService = ShopAccountsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ShopAccountsService);
//# sourceMappingURL=shop-accounts.service.js.map