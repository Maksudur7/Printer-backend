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
var CustomerDataService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomerDataService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const storage_service_1 = require("../../shared/storage/storage.service");
const phone_util_1 = require("../../common/utils/phone.util");
const customer_service_1 = require("./customer.service");
const DAY_MS = 24 * 60 * 60 * 1000;
const SHARED_FILES = /^(uploads\/)?(templates\/assets|suits)\//;
let CustomerDataService = CustomerDataService_1 = class CustomerDataService {
    prisma;
    storage;
    customers;
    logger = new common_1.Logger(CustomerDataService_1.name);
    constructor(prisma, storage, customers) {
        this.prisma = prisma;
        this.storage = storage;
        this.customers = customers;
    }
    async summary(rawPhone) {
        const phone = (0, phone_util_1.normalizeBdPhoneNumber)(rawPhone);
        let customer = await this.prisma.customer.findUnique({ where: { phone } });
        if (!customer) {
            if (!(await this.prisma.order.count({ where: { userPhone: phone } }))) {
                throw new common_1.NotFoundException('এই নম্বরের কোনো তথ্য আমাদের কাছে নেই');
            }
            const { id } = await this.customers.findOrCreate(phone);
            customer = await this.prisma.customer.findUniqueOrThrow({ where: { id } });
        }
        const mine = this.ordersOf(customer);
        const [orders, span, files, running] = await Promise.all([
            this.prisma.order.count({ where: mine }),
            this.prisma.order.aggregate({ where: mine, _min: { createdAt: true }, _max: { createdAt: true } }),
            this.filesOf(customer),
            this.running(mine),
        ]);
        return {
            id: customer.id,
            name: customer.name,
            maskedPhone: (0, phone_util_1.maskPhoneNumber)(phone),
            orders,
            files: files.length,
            firstOrderAt: span._min.createdAt,
            lastOrderAt: span._max.createdAt,
            runningOrders: running,
        };
    }
    async erase(id) {
        const customer = await this.prisma.customer.findUnique({ where: { id } });
        if (!customer)
            throw new common_1.NotFoundException('এই গ্রাহকের তথ্য আগেই মুছে ফেলা হয়েছে');
        const mine = this.ordersOf(customer);
        const running = await this.running(mine);
        if (running.length) {
            throw new common_1.ConflictException(`অর্ডার ${running.map((n) => `#${n}`).join(', ')} এখনো শেষ হয়নি। কাজ বা টাকা ফেরত শেষ হলে মুছুন।`);
        }
        const files = await this.filesOf(customer);
        const failed = [];
        for (const key of files) {
            await this.storage.deleteFile(key).catch((err) => {
                failed.push(key);
                this.logger.error(`Could not delete ${key}: ${err.message}`);
            });
        }
        if (failed.length) {
            throw new common_1.BadGatewayException(`${failed.length}টি ফাইল মোছা যায়নি। একটু পরে আবার চেষ্টা করুন।`);
        }
        const orderIds = (await this.prisma.order.findMany({ where: mine, select: { id: true } })).map((o) => o.id);
        const jobs = { OR: [{ customerId: id }, { orderId: { in: orderIds } }] };
        const gone = { erased: true };
        await this.prisma.$transaction([
            this.prisma.photoJob.updateMany({
                where: jobs,
                data: { processedImagePath: null, sheetImagePath: null, thumbnailPath: null, restoreImagePath: null },
            }),
            this.prisma.designJob.updateMany({
                where: jobs, data: { designData: gone, printFilePath: null, previewImagePath: null },
            }),
            this.prisma.documentJob.updateMany({
                where: jobs, data: { docData: gone, inputDataPath: null, outputFilePath: null, previewImagePath: null },
            }),
            this.prisma.$executeRaw `UPDATE "TemplateJob" SET "templateSnapshot" = "templateSnapshot" - 'body'
        WHERE "customerId" = ${id} OR "orderId" = ANY(${orderIds})`,
            this.prisma.templateJob.updateMany({
                where: jobs, data: { values: gone, outputFilePath: null, previewImagePath: null },
            }),
            this.prisma.printJob.updateMany({ where: { orderId: { in: orderIds } }, data: { payload: client_1.Prisma.DbNull } }),
            this.prisma.orderIssue.updateMany({ where: { orderId: { in: orderIds } }, data: { note: null } }),
            this.prisma.order.updateMany({
                where: { id: { in: orderIds } },
                data: { userPhone: null, userEmail: null, fileName: null, filePath: null, fileUrl: null },
            }),
            this.prisma.otpCode.deleteMany({ where: { phone: customer.phone } }),
            this.prisma.customer.delete({ where: { id } }),
        ]);
        this.logger.log(`Customer ${id} erased: ${files.length} files, ${orderIds.length} orders kept without details`);
        return { success: true, deletedFiles: files.length, keptOrders: orderIds.length };
    }
    ordersOf(customer) {
        return { OR: [{ customerId: customer.id }, { userPhone: customer.phone }] };
    }
    async running(mine) {
        const rows = await this.prisma.order.findMany({
            where: {
                AND: [mine, {
                        OR: [
                            { paymentStatus: 'COMPLETED', printStatus: { in: ['WAITING_FOR_PAYMENT', 'QUEUED', 'PRINTING'] } },
                            {
                                paymentStatus: { in: ['PENDING', 'PARTIAL'] }, printStatus: 'WAITING_FOR_PAYMENT',
                                createdAt: { gte: new Date(Date.now() - DAY_MS) },
                            },
                            { refundRequests: { some: { status: { in: ['REQUESTED', 'APPROVED', 'PROCESSING', 'MANUAL'] } } } },
                        ],
                    }],
            },
            select: { orderNumber: true },
            orderBy: { orderNumber: 'asc' },
            take: 5,
        });
        return rows.map((r) => r.orderNumber);
    }
    async filesOf(customer) {
        const mine = this.ordersOf(customer);
        const jobs = { OR: [{ customerId: customer.id }, { order: mine }] };
        const rows = await Promise.all([
            this.prisma.order.findMany({ where: mine, select: { filePath: true } }),
            this.prisma.photoJob.findMany({
                where: jobs,
                select: {
                    originalImagePath: true, processedImagePath: true, sheetImagePath: true,
                    thumbnailPath: true, restoreImagePath: true,
                },
            }),
            this.prisma.designJob.findMany({ where: jobs, select: { printFilePath: true, previewImagePath: true } }),
            this.prisma.documentJob.findMany({
                where: jobs, select: { inputDataPath: true, outputFilePath: true, previewImagePath: true },
            }),
            this.prisma.templateJob.findMany({ where: jobs, select: { outputFilePath: true, previewImagePath: true } }),
        ]);
        const keys = rows.flat().flatMap((row) => Object.values(row));
        return [...new Set(keys)].filter((k) => !!k && !SHARED_FILES.test(k) && this.storage.fileExists(k));
    }
};
exports.CustomerDataService = CustomerDataService;
exports.CustomerDataService = CustomerDataService = CustomerDataService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService,
        customer_service_1.CustomerService])
], CustomerDataService);
//# sourceMappingURL=customer-data.service.js.map