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
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const money_1 = require("../../common/money");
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
    taken() {
        return this.prisma.$queryRaw `
      SELECT t."kioskId", t.cash, t.rate, SUM(t.amount) AS amount, COUNT(*)::int AS orders
      FROM (
        SELECT DISTINCT ON (o.id) o."kioskId", (p.method = 'CASH') AS cash,
               COALESCE(p."commissionRate", k."commissionRate") AS rate,
               o."paidAmount" AS amount
        FROM "Order" o
        JOIN "Payment" p ON p."orderId" = o.id AND p.status = 'SETTLED' AND p.amount > 0
        JOIN "Kiosk" k ON k."deviceId" = o."kioskId"
        WHERE o."paymentStatus" = 'COMPLETED'
        ORDER BY o.id, p."settledAt"
      ) t
      GROUP BY 1, 2, 3`;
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
        const createdAt = { gte: new Date(Date.now() - days * 86_400_000) };
        const paid = { createdAt, paymentStatus: 'COMPLETED' };
        const anHourAgo = new Date(Date.now() - 3_600_000);
        const [created, paidOrders, printed, stuck, money_, openIssues, issues, customers, returning] = await Promise.all([
            this.prisma.order.count({ where: { createdAt } }),
            this.prisma.order.count({ where: paid }),
            this.prisma.order.count({ where: { ...paid, printStatus: 'COMPLETED' } }),
            this.prisma.order.count({ where: { ...paid, OR: [
                        { printStatus: 'FAILED' },
                        { printStatus: { in: ['QUEUED', 'PRINTING'] }, updatedAt: { lt: anHourAgo } },
                    ] } }),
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
        ]);
        return {
            days, created, paid: paidOrders, printed, stuck,
            income: (0, money_1.money)(money_._sum.paidAmount ?? 0),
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