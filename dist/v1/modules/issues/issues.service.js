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
exports.IssuesService = exports.ISSUE_RESOLUTIONS = exports.ISSUE_REASONS = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
exports.ISSUE_REASONS = [
    'NOT_PRINTED', 'BAD_QUALITY', 'WRONG_PRINT', 'WRONG_COUNT', 'PAYMENT', 'OTHER',
];
exports.ISSUE_RESOLUTIONS = ['REPRINTED', 'REFUNDED', 'EXPLAINED'];
let IssuesService = class IssuesService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    customerView(issue) {
        return issue && {
            reason: issue.reason, note: issue.note, status: issue.status,
            resolution: issue.resolution, createdAt: issue.createdAt, resolvedAt: issue.resolvedAt,
        };
    }
    async forOrder(orderId) {
        return { issue: this.customerView(await this.prisma.orderIssue.findUnique({ where: { orderId } })) };
    }
    async report(orderId, body) {
        const reason = String(body?.reason ?? '');
        if (!exports.ISSUE_REASONS.includes(reason)) {
            throw new common_1.BadRequestException('কী সমস্যা হয়েছে, একটি বেছে নিন');
        }
        const note = String(body?.note ?? '').trim().slice(0, 500) || null;
        const order = await this.prisma.order.findUnique({ where: { id: orderId } });
        if (!order)
            throw new common_1.NotFoundException('অর্ডারটি পাওয়া যায়নি');
        if (!['COMPLETED', 'REFUNDED'].includes(order.paymentStatus) && reason !== 'PAYMENT') {
            throw new common_1.BadRequestException('পেমেন্ট হওয়ার পর সমস্যা জানানো যাবে');
        }
        const fresh = { reason, note, status: 'OPEN',
            resolution: null, resolvedBy: null, resolvedAt: null };
        const issue = await this.prisma.orderIssue.upsert({
            where: { orderId },
            create: { orderId, kioskId: order.kioskId, ...fresh },
            update: { ...fresh, createdAt: new Date() },
        });
        return { issue: this.customerView(issue) };
    }
    async list(req, status) {
        const rows = await this.prisma.orderIssue.findMany({
            where: {
                ...(req.kiosk ? { kioskId: req.kiosk.deviceId } : {}),
                ...(status === 'OPEN' || status === 'RESOLVED' ? { status } : {}),
            },
            orderBy: { createdAt: 'desc' },
            take: 200,
            include: {
                order: {
                    select: {
                        orderNumber: true, serviceType: true, fileName: true, totalAmount: true,
                        paymentStatus: true, printStatus: true, userPhone: true,
                        customer: { select: { name: true, phone: true } },
                        kiosk: { select: { name: true } },
                    },
                },
            },
        });
        return rows.map(({ order, ...issue }) => {
            const phone = order.customer?.phone ?? order.userPhone ?? null;
            return {
                ...issue,
                orderNumber: order.orderNumber,
                serviceType: order.serviceType,
                fileName: order.fileName,
                totalAmount: order.totalAmount,
                paymentStatus: order.paymentStatus,
                printStatus: order.printStatus,
                shopName: order.kiosk?.name ?? null,
                customerName: order.customer?.name ?? null,
                phoneLast4: phone?.slice(-4) ?? null,
                ...(req.kiosk ? {} : { phone }),
            };
        });
    }
    async resolve(req, id, resolutionRaw) {
        const resolution = String(resolutionRaw ?? '');
        if (!exports.ISSUE_RESOLUTIONS.includes(resolution)) {
            throw new common_1.BadRequestException('কীভাবে সমাধান হলো, একটি বেছে নিন');
        }
        const issue = await this.prisma.orderIssue.findUnique({ where: { id } });
        if (!issue)
            throw new common_1.NotFoundException('অভিযোগটি পাওয়া যায়নি');
        if (req.kiosk && issue.kioskId !== req.kiosk.deviceId) {
            throw new common_1.ForbiddenException('এটি অন্য দোকানের');
        }
        return this.prisma.orderIssue.update({
            where: { id },
            data: {
                status: 'RESOLVED', resolution, resolvedAt: new Date(),
                resolvedBy: req.kiosk ? `shop:${req.kiosk.deviceId}` : req.user?.email ?? null,
            },
        });
    }
};
exports.IssuesService = IssuesService;
exports.IssuesService = IssuesService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], IssuesService);
//# sourceMappingURL=issues.service.js.map