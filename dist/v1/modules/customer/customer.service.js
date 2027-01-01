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
var CustomerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomerService = void 0;
const common_1 = require("@nestjs/common");
const money_1 = require("../../common/money");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const phone_util_1 = require("../../common/utils/phone.util");
let CustomerService = CustomerService_1 = class CustomerService {
    prisma;
    logger = new common_1.Logger(CustomerService_1.name);
    constructor(prisma) {
        this.prisma = prisma;
    }
    async findOrCreate(rawPhone, name, email, pin) {
        const normalized = (0, phone_util_1.normalizeBdPhoneNumber)(rawPhone);
        const existing = await this.prisma.customer.findUnique({ where: { phone: normalized } });
        let pinHash = undefined;
        if (pin && !existing) {
            pinHash = await (0, phone_util_1.hashCustomerPin)(pin);
        }
        const customer = await this.prisma.customer.upsert({
            where: { phone: normalized },
            update: {
                lastVisitAt: new Date(),
                ...(name && !existing?.name ? { name } : {}),
                ...(email && !existing?.email ? { email } : {}),
            },
            create: {
                phone: normalized,
                name: name || null,
                email: email || null,
                pinHash: pinHash || null,
                lastVisitAt: new Date(),
            },
        });
        const { pinHash: _omit, ...publicCustomer } = customer;
        return publicCustomer;
    }
    async create(dto) {
        const phone = (0, phone_util_1.normalizeBdPhoneNumber)(dto.phone);
        const existing = await this.prisma.customer.findUnique({ where: { phone } });
        if (existing)
            return { id: existing.id };
        const { id } = await this.findOrCreate(dto.phone, dto.name, dto.email, dto.pin);
        return { id };
    }
    async searchByPhone(rawPhone) {
        const normalized = (0, phone_util_1.normalizeBdPhoneNumber)(rawPhone);
        const customer = await this.prisma.customer.findUnique({
            where: { phone: normalized },
            include: {
                photoJobs: {
                    orderBy: { createdAt: 'desc' },
                    take: 20,
                    select: {
                        id: true,
                        token: true,
                        status: true,
                        thumbnailPath: true,
                        processedImagePath: true,
                        layoutPreset: true,
                        copyCount: true,
                        totalAmount: true,
                        createdAt: true,
                        reprintCount: true,
                        lastReprintAt: true,
                    },
                },
                designJobs: {
                    orderBy: { createdAt: 'desc' },
                    take: 20,
                    select: {
                        id: true,
                        token: true,
                        status: true,
                        templateName: true,
                        serviceType: true,
                        previewImagePath: true,
                        copyCount: true,
                        totalAmount: true,
                        createdAt: true,
                        reprintCount: true,
                        lastReprintAt: true,
                    },
                },
                documentJobs: {
                    orderBy: { createdAt: 'desc' },
                    take: 20,
                    select: {
                        id: true,
                        token: true,
                        status: true,
                        docType: true,
                        outputFilePath: true,
                        copyCount: true,
                        totalAmount: true,
                        createdAt: true,
                        reprintCount: true,
                        lastReprintAt: true,
                    },
                },
                orders: {
                    orderBy: { createdAt: 'desc' },
                    take: 10,
                    select: {
                        id: true,
                        orderNumber: true,
                        serviceType: true,
                        paymentStatus: true,
                        printStatus: true,
                        totalAmount: true,
                        createdAt: true,
                    },
                },
            },
        });
        if (!customer) {
            throw new common_1.NotFoundException(`Phone ${rawPhone} দিয়ে কোনো কাস্টমার পাওয়া যায়নি`);
        }
        const { pinHash: _omit, ...publicCustomer } = customer;
        return { ...publicCustomer, maskedPhone: (0, phone_util_1.maskPhoneNumber)(customer.phone) };
    }
    async findById(id) {
        const customer = await this.prisma.customer.findUnique({
            where: { id },
        });
        if (!customer) {
            throw new common_1.NotFoundException(`Customer ID ${id} পাওয়া যায়নি`);
        }
        const { pinHash: _omit, ...publicCustomer } = customer;
        return { ...publicCustomer, maskedPhone: (0, phone_util_1.maskPhoneNumber)(customer.phone) };
    }
    async getCustomerJobs(id) {
        const customer = await this.prisma.customer.findUnique({
            where: { id },
            include: {
                photoJobs: { orderBy: { createdAt: 'desc' } },
                designJobs: { orderBy: { createdAt: 'desc' } },
                documentJobs: { orderBy: { createdAt: 'desc' } },
                orders: { orderBy: { createdAt: 'desc' }, take: 20 },
            },
        });
        if (!customer) {
            throw new common_1.NotFoundException(`Customer ID ${id} পাওয়া যায়নি`);
        }
        return {
            customerId: customer.id,
            phone: customer.phone,
            maskedPhone: (0, phone_util_1.maskPhoneNumber)(customer.phone),
            name: customer.name,
            totalJobs: customer.totalJobs,
            photoJobs: customer.photoJobs,
            designJobs: customer.designJobs,
            documentJobs: customer.documentJobs,
            orders: customer.orders,
        };
    }
    async getCustomerHistory(id, page = 1, limit = 10, serviceType) {
        const customer = await this.prisma.customer.findUnique({ where: { id } });
        if (!customer) {
            throw new common_1.NotFoundException(`Customer ID ${id} পাওয়া যায়নি`);
        }
        const take = Math.max(1, Math.min(50, Number(limit) || 10));
        const skip = Math.max(0, (Number(page) || 1) - 1) * take;
        const [photoJobs, designJobs, documentJobs, orders] = await Promise.all([
            (!serviceType || serviceType === 'PHOTO_STUDIO')
                ? this.prisma.photoJob.findMany({
                    where: { customerId: id },
                    orderBy: { createdAt: 'desc' },
                    take,
                    skip,
                })
                : [],
            (!serviceType || serviceType === 'DESIGN_STUDIO')
                ? this.prisma.designJob.findMany({
                    where: { customerId: id },
                    orderBy: { createdAt: 'desc' },
                    take,
                    skip,
                })
                : [],
            (!serviceType || serviceType === 'DOCUMENT_SERVICE')
                ? this.prisma.documentJob.findMany({
                    where: { customerId: id },
                    orderBy: { createdAt: 'desc' },
                    take,
                    skip,
                })
                : [],
            (!serviceType || serviceType === 'GENERAL_PRINT')
                ? this.prisma.order.findMany({
                    where: { customerId: id },
                    orderBy: { createdAt: 'desc' },
                    take,
                    skip,
                })
                : [],
        ]);
        const combined = [
            ...photoJobs.map((j) => ({ ...j, itemType: 'photo' })),
            ...designJobs.map((j) => ({ ...j, itemType: 'design' })),
            ...documentJobs.map((j) => ({ ...j, itemType: 'document' })),
            ...orders.map((o) => ({ ...o, itemType: 'order' })),
        ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        return {
            customerId: id,
            phone: customer.phone,
            name: customer.name,
            page: Number(page) || 1,
            limit: take,
            totalItems: combined.length,
            items: combined.slice(0, take),
        };
    }
    async verifyCustomerPin(phone, pin) {
        const normalized = (0, phone_util_1.normalizeBdPhoneNumber)(phone);
        const customer = await this.prisma.customer.findUnique({
            where: { phone: normalized },
        });
        if (!customer)
            throw new common_1.NotFoundException('কাস্টমার পাওয়া যায়নি');
        if (!customer.pinHash)
            return false;
        if (!pin || !/^\d{4}$/.test(String(pin)))
            return false;
        const isValid = await (0, phone_util_1.verifyCustomerPin)(pin, customer.pinHash);
        if (!isValid) {
            throw new common_1.UnauthorizedException('ভুল পিন নম্বর');
        }
        return true;
    }
    async exportCustomerData(id) {
        const customer = await this.prisma.customer.findUnique({
            where: { id },
            include: {
                photoJobs: {
                    orderBy: { createdAt: 'desc' },
                },
                designJobs: {
                    orderBy: { createdAt: 'desc' },
                },
                documentJobs: {
                    orderBy: { createdAt: 'desc' },
                },
                templateJobs: {
                    orderBy: { createdAt: 'desc' },
                },
                orders: {
                    orderBy: { createdAt: 'desc' },
                    include: { payments: true },
                },
            },
        });
        if (!customer) {
            throw new common_1.NotFoundException(`Customer ID ${id} পাওয়া যায়নি`);
        }
        return {
            exportedAt: new Date().toISOString(),
            compliance: 'Personal Data Protection & Privacy Export (GDPR-like)',
            customer: {
                id: customer.id,
                phone: customer.phone,
                name: customer.name,
                email: customer.email,
                totalJobs: customer.totalJobs,
                totalSpent: (0, money_1.addMoney)(...customer.orders
                    .filter((o) => o.paymentStatus === 'COMPLETED').map((o) => o.paidAmount)),
                lastVisitAt: customer.lastVisitAt,
                createdAt: customer.createdAt,
            },
            summary: {
                totalPhotoJobs: customer.photoJobs.length,
                totalDesignJobs: customer.designJobs.length,
                totalDocumentJobs: customer.documentJobs.length,
                totalTemplateJobs: customer.templateJobs.length,
                totalOrders: customer.orders.length,
            },
            jobs: {
                photoJobs: customer.photoJobs.map((j) => ({
                    token: j.token,
                    layoutPreset: j.layoutPreset,
                    paperType: j.paperType,
                    copyCount: j.copyCount,
                    totalAmount: j.totalAmount,
                    status: j.status,
                    createdAt: j.createdAt,
                    reprintCount: j.reprintCount,
                    hasProcessedImage: !!j.processedImagePath,
                    hasThumbnail: !!j.thumbnailPath,
                })),
                designJobs: customer.designJobs.map((j) => ({
                    token: j.token,
                    templateName: j.templateName,
                    serviceType: j.serviceType,
                    copyCount: j.copyCount,
                    totalAmount: j.totalAmount,
                    status: j.status,
                    createdAt: j.createdAt,
                    reprintCount: j.reprintCount,
                    hasPrintFile: !!j.printFilePath,
                    details: j.designData,
                })),
                documentJobs: customer.documentJobs.map((j) => ({
                    token: j.token,
                    docType: j.docType,
                    copyCount: j.copyCount,
                    totalAmount: j.totalAmount,
                    status: j.status,
                    createdAt: j.createdAt,
                    reprintCount: j.reprintCount,
                    hasOutputFile: !!j.outputFilePath,
                    details: j.docData,
                })),
                templateJobs: customer.templateJobs.map((j) => ({
                    token: j.token,
                    templateTitle: j.templateTitle,
                    copyCount: j.copyCount,
                    totalAmount: j.totalAmount,
                    status: j.status,
                    createdAt: j.createdAt,
                    reprintCount: j.reprintCount,
                    hasOutputFile: !!j.outputFilePath,
                    details: j.values,
                })),
            },
            orders: customer.orders.map((o) => ({
                id: o.id,
                orderNumber: o.orderNumber,
                serviceType: o.serviceType,
                fileName: o.fileName,
                totalAmount: o.totalAmount,
                paidAmount: o.paidAmount,
                paymentStatus: o.paymentStatus,
                printStatus: o.printStatus,
                createdAt: o.createdAt,
                payments: o.payments.map((p) => ({
                    amount: p.amount,
                    method: p.method,
                    transactionId: p.transactionId,
                    createdAt: p.createdAt,
                })),
            })),
        };
    }
};
exports.CustomerService = CustomerService;
exports.CustomerService = CustomerService = CustomerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], CustomerService);
//# sourceMappingURL=customer.service.js.map