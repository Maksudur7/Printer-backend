"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var OrderService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const print_gateway_1 = require("../print-gateway/print.gateway");
const pdf_lib_1 = require("pdf-lib");
const fs = __importStar(require("fs"));
const client_1 = require("@prisma/client");
const storage_service_1 = require("../../shared/storage/storage.service");
const image_upload_util_1 = require("../../common/utils/image-upload.util");
require("multer");
const app_config_1 = require("../config/app-config");
const shop_config_1 = require("../config/shop-config");
const file_ownership_1 = require("../../shared/storage/file-ownership");
const phone_util_1 = require("../../common/utils/phone.util");
const money_1 = require("../../common/money");
let OrderService = OrderService_1 = class OrderService {
    prisma;
    printGateway;
    storage;
    logger = new common_1.Logger(OrderService_1.name);
    constructor(prisma, printGateway, storage) {
        this.prisma = prisma;
        this.printGateway = printGateway;
        this.storage = storage;
    }
    signedFileUrl(filePath, kioskId) {
        if (!filePath || !this.storage)
            return null;
        const clean = String(filePath).replace(/\\/g, '/')
            .replace(/^.*\/uploads\//, '').replace(/^\.?\/?uploads\//, '');
        return this.storage.getSignedUrl(clean, 6 * 3600, kioskId);
    }
    async assertDownloadAllowed(filename, auth) {
        if (auth.isAdmin)
            return;
        if (!auth.kioskDeviceId) {
            throw new common_1.ForbiddenException('Kiosk authentication required');
        }
        const owner = await (0, file_ownership_1.findFileOwnerKioskId)(this.prisma, filename);
        if (owner !== auth.kioskDeviceId) {
            throw new common_1.ForbiddenException('File belongs to another shop');
        }
    }
    selectPrinter(printers, isColor) {
        return (0, shop_config_1.selectPrinterForRole)(printers, 'upload', isColor);
    }
    async createOrder(data, file) {
        if (!file) {
            throw new common_1.BadRequestException('No file uploaded. Please select a file with key "file"');
        }
        const appConfig = await (0, app_config_1.assertServiceEnabled)(this.prisma, 'upload', data.kioskId)
            .catch((err) => {
            if (file.path)
                fs.promises.unlink(file.path).catch(() => null);
            throw err;
        });
        const rawKioskId = (data.kioskId || '').toString().trim();
        this.logger.log(`[ORDER] Creating order for Kiosk: "${rawKioskId}"`);
        const kiosk = await this.prisma.kiosk.findUnique({
            where: { deviceId: rawKioskId },
        });
        if (!kiosk) {
            this.logger.error(`Kiosk not found in DB: "${rawKioskId}"`);
            if (file.path)
                fs.promises.unlink(file.path).catch(() => null);
            throw new common_1.BadRequestException(`Invalid Kiosk ID: "${rawKioskId}". Please ensure the Kiosk is registered.`);
        }
        await (0, image_upload_util_1.convertHeicFileInPlace)(file);
        if (String(file.mimetype || '').startsWith('image/')) {
            let head = file.buffer
                ? file.buffer.subarray(0, 64)
                : null;
            if (!head && file.path && fs.existsSync(file.path)) {
                head = Buffer.alloc(64);
                const fd = fs.openSync(file.path, 'r');
                try {
                    head = head.subarray(0, fs.readSync(fd, head, 0, 64, 0));
                }
                finally {
                    fs.closeSync(fd);
                }
            }
            if (!(0, image_upload_util_1.sniffImageFormat)(head)) {
                if (file.path)
                    fs.promises.unlink(file.path).catch(() => null);
                throw new common_1.BadRequestException('Image file could not be read (corrupt or unsupported format)');
            }
        }
        let pageCount = typeof data.pageCount === 'number'
            ? data.pageCount
            : parseInt(String(data.pageCount || '1'), 10) || 1;
        if (file.mimetype === 'application/pdf') {
            try {
                let dataBuffer = null;
                if (file.path && fs.existsSync(file.path)) {
                    dataBuffer = fs.readFileSync(file.path);
                }
                else if (file.buffer) {
                    dataBuffer = file.buffer;
                }
                if (dataBuffer) {
                    const pdfDoc = await pdf_lib_1.PDFDocument.load(dataBuffer);
                    pageCount = pdfDoc.getPageCount();
                }
            }
            catch (error) {
                if (file.path)
                    fs.promises.unlink(file.path).catch(() => null);
                throw new common_1.BadRequestException('PDF file could not be read (corrupt or password-protected)');
            }
        }
        else if (String(file.mimetype || '').startsWith('image/')) {
            pageCount = 1;
        }
        pageCount = Math.min(10000, Math.max(1, Math.floor(pageCount) || 1));
        const isColor = typeof data.isColor === 'boolean'
            ? data.isColor
            : String(data.isColor).toLowerCase() === 'true';
        const copyCount = Math.min(1000, Math.max(1, Math.floor(typeof data.copyCount === 'number'
            ? data.copyCount
            : parseInt(String(data.copyCount || '1'), 10) || 1)));
        const isDuplex = typeof data.isDuplex === 'boolean'
            ? data.isDuplex
            : String(data.isDuplex).toLowerCase() === 'true';
        const rate = isColor ? appConfig.colorPrice : appConfig.bwPrice;
        const totalAmount = (0, money_1.mulQty)(rate, pageCount * copyCount);
        const fileUrl = null;
        const order = await this.prisma.order.create({
            data: {
                userId: data.userId ? String(data.userId).slice(0, 128) : null,
                userEmail: data.userEmail ? String(data.userEmail).slice(0, 254) : null,
                userPhone: data.userPhone
                    ? (0, phone_util_1.tryNormalizeBdPhoneNumber)(data.userPhone) ??
                        (() => { throw new common_1.BadRequestException('সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন'); })()
                    : null,
                kioskId: kiosk.deviceId,
                filePath: file.path || null,
                fileName: file.originalname,
                fileUrl: fileUrl,
                pageCount: pageCount,
                copyCount: copyCount,
                isColor: isColor,
                isDuplex: isDuplex,
                orientation: ['portrait', 'landscape'].includes(String(data.orientation || 'portrait').toLowerCase())
                    ? String(data.orientation || 'portrait').toLowerCase() : 'portrait',
                paperSize: ['A4', 'A3', 'A5', 'LEGAL', 'LETTER', '4R', '5R', '6R', '8R']
                    .includes(String(data.paperSize || 'A4').toUpperCase())
                    ? String(data.paperSize || 'A4').toUpperCase() : 'A4',
                fitMode: ['fit', 'fill'].includes(String(data.fitMode || 'fit').toLowerCase())
                    ? String(data.fitMode || 'fit').toLowerCase() : 'fit',
                totalAmount: totalAmount,
                paymentStatus: client_1.PaymentStatus.PENDING,
                printStatus: client_1.PrintStatus.WAITING_FOR_PAYMENT,
            },
        });
        return order;
    }
    async getPendingOrders(kioskId) {
        const orders = await this.prisma.order.findMany({
            where: {
                kioskId,
                paymentStatus: client_1.PaymentStatus.COMPLETED,
                printStatus: {
                    in: [client_1.PrintStatus.QUEUED, client_1.PrintStatus.WAITING_FOR_PAYMENT],
                },
            },
            orderBy: { createdAt: 'asc' },
        });
        return orders.filter((o) => o.serviceType !== 'TEMPLATE_STUDIO' || o.filePath);
    }
    async findAll(page = 1, limit = 50) {
        const pageNum = Math.max(1, Math.floor(Number(page)) || 1);
        const limitNum = Math.min(100, Math.max(1, Math.floor(Number(limit)) || 50));
        const skip = (pageNum - 1) * limitNum;
        return this.prisma.order.findMany({
            skip,
            take: limitNum,
            orderBy: { createdAt: 'desc' },
        });
    }
    async findOne(id) {
        const order = await this.prisma.order.findUnique({ where: { id } });
        if (!order)
            throw new common_1.NotFoundException(`Order with ID ${id} not found`);
        const { userId, userEmail, userPhone, filePath, fileUrl, ...safe } = order;
        return safe;
    }
    async update(id, updateOrderDto) {
        const order = await this.prisma.order.findUnique({ where: { id } });
        if (!order) {
            throw new common_1.NotFoundException('Order not found');
        }
        if (updateOrderDto.paymentStatus === client_1.PaymentStatus.COMPLETED &&
            order.paymentStatus !== client_1.PaymentStatus.COMPLETED) {
            const updatedOrder = await this.prisma.order.update({
                where: { id },
                data: {
                    ...updateOrderDto,
                    printStatus: client_1.PrintStatus.QUEUED,
                },
            });
            const kiosk = await this.prisma.kiosk.findUnique({
                where: { deviceId: order.kioskId },
                include: {
                    printers: {
                        where: { isActive: true },
                    },
                },
            });
            const selectedPrinter = this.selectPrinter(kiosk?.printers, order.isColor);
            const jobSent = this.printGateway.sendPrintJob(order.kioskId, {
                orderId: updatedOrder.id,
                orderNumber: updatedOrder.orderNumber,
                fileUrl: this.signedFileUrl(updatedOrder.filePath, updatedOrder.kioskId) || updatedOrder.fileUrl,
                filePath: updatedOrder.filePath,
                fileName: updatedOrder.fileName,
                pageCount: updatedOrder.pageCount,
                copyCount: updatedOrder.copyCount,
                isColor: updatedOrder.isColor,
                isDuplex: updatedOrder.isDuplex,
                orientation: updatedOrder.orientation,
                targetPrinter: selectedPrinter?.windowsName || null,
            });
            if (!jobSent) {
                this.logger.warn(`Kiosk ${order.kioskId} is OFFLINE. Order ${id} queued in DB.`);
            }
            return updatedOrder;
        }
        if (order.paymentStatus !== client_1.PaymentStatus.COMPLETED &&
            !updateOrderDto.paymentStatus) {
            throw new common_1.ForbiddenException('Please complete your payment before updating order status');
        }
        return await this.prisma.order.update({
            where: { id },
            data: updateOrderDto,
        });
    }
    async remove(id) {
        await this.findOne(id);
        return this.prisma.order.delete({ where: { id } });
    }
};
exports.OrderService = OrderService;
exports.OrderService = OrderService = OrderService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        print_gateway_1.PrintGateway,
        storage_service_1.StorageService])
], OrderService);
//# sourceMappingURL=order.service.js.map