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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var JobSearchService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.JobSearchService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const photo_studio_service_1 = require("../photo-studio/photo-studio.service");
const design_studio_service_1 = require("../design-studio/design-studio.service");
const document_studio_service_1 = require("../document-studio/document-studio.service");
const template_studio_service_1 = require("../template-studio/template-studio.service");
const customer_service_1 = require("../customer/customer.service");
const phone_util_1 = require("../../common/utils/phone.util");
const token_util_1 = require("../../common/utils/token.util");
const otp_service_1 = require("./otp.service");
const common_2 = require("@nestjs/common");
let JobSearchService = JobSearchService_1 = class JobSearchService {
    prisma;
    photoStudioService;
    designStudioService;
    documentStudioService;
    templateStudioService;
    customerService;
    otp;
    logger = new common_1.Logger(JobSearchService_1.name);
    constructor(prisma, photoStudioService, designStudioService, documentStudioService, templateStudioService, customerService, otp) {
        this.prisma = prisma;
        this.photoStudioService = photoStudioService;
        this.designStudioService = designStudioService;
        this.documentStudioService = documentStudioService;
        this.templateStudioService = templateStudioService;
        this.customerService = customerService;
        this.otp = otp;
    }
    async search(query, auth = {}) {
        if (!query || typeof query !== 'string') {
            throw new common_1.BadRequestException('সার্চ কুয়েরি দেওয়া আবশ্যক');
        }
        const q = query.trim();
        const normalizedToken = (0, token_util_1.normalizeServiceToken)(q);
        if ((0, token_util_1.isServiceToken)(normalizedToken) || /^(PH|DS|DC|TP)-/i.test(q)) {
            return this.searchByToken(normalizedToken);
        }
        try {
            const normalizedPhone = (0, phone_util_1.normalizeBdPhoneNumber)(q);
            await this.requirePhoneAuth(normalizedPhone, auth);
            return await this.searchByPhone(normalizedPhone);
        }
        catch (err) {
            if (err instanceof common_2.UnauthorizedException)
                throw err;
            throw new common_2.UnauthorizedException('Phone number diye search korun PIN/OTP shoho, ba job token din');
        }
    }
    async requirePhoneAuth(phone, auth) {
        if (auth.token && this.otp?.verifyToken(auth.token) === phone)
            return;
        const customer = await this.prisma.customer.findUnique({ where: { phone } });
        if (!customer)
            throw new common_1.NotFoundException('Customer not found');
        if (customer.pinHash && auth.pin) {
            const ok = await this.customerService.verifyCustomerPin(phone, auth.pin);
            if (ok)
                return;
            throw new common_2.UnauthorizedException('Incorrect PIN');
        }
        throw new common_2.UnauthorizedException(customer.pinHash
            ? 'PIN required: send x-customer-pin header (or POST body pin), or OTP token'
            : 'OTP verification required: POST /v1/search/otp/request');
    }
    sanitizeJob(job) {
        if (!job)
            return job;
        const { customer, order, ...rest } = job;
        const templateCategory = rest.templateSnapshot?.category;
        for (const k of Object.keys(rest)) {
            if (/Path$/.test(k) || ['designData', 'docData', 'values', 'templateSnapshot'].includes(k))
                delete rest[k];
        }
        return { ...rest,
            ...(templateCategory ? { templateCategory } : {}),
            order: order ? { id: order.id, orderNumber: order.orderNumber,
                paymentStatus: order.paymentStatus, printStatus: order.printStatus,
                totalAmount: order.totalAmount, copyCount: order.copyCount } : null };
    }
    async searchByToken(token) {
        const prefix = token.slice(0, 2).toUpperCase();
        if (prefix === 'PH') {
            const job = await this.prisma.photoJob.findUnique({
                where: { token },
                include: {
                    customer: { select: { id: true, name: true, phone: true } },
                    order: true,
                },
            });
            if (job) {
                return {
                    type: 'photo',
                    token: job.token,
                    serviceType: 'PHOTO_STUDIO',
                    job: this.sanitizeJob(job),
                    customer: job.customer ? { maskedPhone: (0, phone_util_1.maskPhoneNumber)(job.customer.phone) } : null,
                };
            }
        }
        if (prefix === 'DS') {
            const job = await this.prisma.designJob.findUnique({
                where: { token },
                include: {
                    customer: { select: { id: true, name: true, phone: true } },
                    order: true,
                },
            });
            if (job) {
                return {
                    type: 'design',
                    token: job.token,
                    serviceType: 'DESIGN_STUDIO',
                    job: this.sanitizeJob(job),
                    customer: job.customer ? { maskedPhone: (0, phone_util_1.maskPhoneNumber)(job.customer.phone) } : null,
                };
            }
        }
        if (prefix === 'DC') {
            const job = await this.prisma.documentJob.findUnique({
                where: { token },
                include: {
                    customer: { select: { id: true, name: true, phone: true } },
                    order: true,
                },
            });
            if (job) {
                return {
                    type: 'document',
                    token: job.token,
                    serviceType: 'DOCUMENT_SERVICE',
                    job: this.sanitizeJob(job),
                    customer: job.customer ? { maskedPhone: (0, phone_util_1.maskPhoneNumber)(job.customer.phone) } : null,
                };
            }
        }
        if (prefix === 'TP') {
            const job = await this.prisma.templateJob?.findUnique({
                where: { token },
                include: {
                    customer: { select: { id: true, name: true, phone: true } },
                    order: true,
                },
            }).catch(() => null);
            if (job) {
                return {
                    type: 'template',
                    token,
                    serviceType: 'TEMPLATE_STUDIO',
                    job: this.sanitizeJob(job),
                    customer: job.customer ? { maskedPhone: (0, phone_util_1.maskPhoneNumber)(job.customer.phone) } : null,
                };
            }
        }
        const [photo, design, doc, tpl] = await Promise.all([
            this.prisma.photoJob.findUnique({ where: { token }, include: { customer: true, order: true } }),
            this.prisma.designJob.findUnique({ where: { token }, include: { customer: true, order: true } }),
            this.prisma.documentJob.findUnique({ where: { token }, include: { customer: true, order: true } }),
            this.prisma.templateJob?.findUnique({ where: { token }, include: { customer: true, order: true } }).catch(() => null),
        ]);
        if (photo)
            return { type: 'photo', serviceType: 'PHOTO_STUDIO', job: this.sanitizeJob(photo) };
        if (design)
            return { type: 'design', serviceType: 'DESIGN_STUDIO', job: this.sanitizeJob(design) };
        if (doc)
            return { type: 'document', serviceType: 'DOCUMENT_SERVICE', job: this.sanitizeJob(doc) };
        if (tpl)
            return { type: 'template', serviceType: 'TEMPLATE_STUDIO', job: this.sanitizeJob(tpl) };
        throw new common_1.NotFoundException(`টোকেন (${token}) দিয়ে কোনো জব পাওয়া যায়নি`);
    }
    async searchByPhone(phone) {
        const customer = await this.prisma.customer.findUnique({
            where: { phone },
            include: {
                photoJobs: {
                    orderBy: { createdAt: 'desc' },
                    take: 15,
                },
                designJobs: {
                    orderBy: { createdAt: 'desc' },
                    take: 15,
                },
                documentJobs: {
                    orderBy: { createdAt: 'desc' },
                    take: 15,
                },
                templateJobs: {
                    orderBy: { createdAt: 'desc' },
                    take: 15,
                },
                orders: {
                    orderBy: { createdAt: 'desc' },
                    take: 15,
                },
            },
        });
        if (!customer) {
            throw new common_1.NotFoundException(`ফোন নম্বর (${phone}) দিয়ে কোনো কাস্টমার বা জব পাওয়া যায়নি`);
        }
        const { pinHash: _omit, photoJobs, designJobs, documentJobs, templateJobs, orders, ...safeCustomer } = customer;
        const strip = (jobs) => jobs.map((j) => this.sanitizeJob(j));
        return {
            type: 'customer',
            customer: { ...safeCustomer,
                maskedPhone: (0, phone_util_1.maskPhoneNumber)(customer.phone),
                photoJobs: strip(photoJobs), designJobs: strip(designJobs),
                documentJobs: strip(documentJobs),
                templateJobs: strip(templateJobs ?? []),
                orders: orders.map((o) => {
                    const { filePath, fileUrl, userEmail, ...rest } = o;
                    return rest;
                }) },
        };
    }
    async reprint(dto) {
        const token = (0, token_util_1.normalizeServiceToken)(dto.token);
        const prefix = token.slice(0, 2);
        if (prefix === 'PH') {
            return this.photoStudioService.reprint(token, {
                kioskId: dto.kioskId,
                copyCount: dto.copyCount,
                paperType: dto.paperType || undefined,
                printerName: dto.printerName,
            });
        }
        if (prefix === 'DS') {
            return this.designStudioService.reprint(token, {
                kioskId: dto.kioskId,
                copyCount: dto.copyCount,
            });
        }
        if (prefix === 'DC') {
            return this.documentStudioService.reprint(token, {
                kioskId: dto.kioskId,
                copyCount: dto.copyCount,
            });
        }
        if (prefix === 'TP') {
            return this.templateStudioService.reprint(token, {
                kioskId: dto.kioskId,
                copyCount: dto.copyCount,
            });
        }
        const [photo, design, doc, tpl] = await Promise.all([
            this.prisma.photoJob.findUnique({ where: { token } }),
            this.prisma.designJob.findUnique({ where: { token } }),
            this.prisma.documentJob.findUnique({ where: { token } }),
            this.prisma.templateJob?.findUnique({ where: { token } }).catch(() => null),
        ]);
        if (photo) {
            return this.photoStudioService.reprint(token, {
                kioskId: dto.kioskId,
                copyCount: dto.copyCount,
                printerName: dto.printerName,
            });
        }
        if (design) {
            return this.designStudioService.reprint(token, {
                kioskId: dto.kioskId,
                copyCount: dto.copyCount,
            });
        }
        if (doc) {
            return this.documentStudioService.reprint(token, {
                kioskId: dto.kioskId,
                copyCount: dto.copyCount,
            });
        }
        if (tpl) {
            return this.templateStudioService.reprint(token, {
                kioskId: dto.kioskId,
                copyCount: dto.copyCount,
            });
        }
        throw new common_1.NotFoundException(`টোকেন (${token}) দিয়ে কোনো জব পাওয়া যায়নি`);
    }
};
exports.JobSearchService = JobSearchService;
exports.JobSearchService = JobSearchService = JobSearchService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(6, (0, common_2.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        photo_studio_service_1.PhotoStudioService,
        design_studio_service_1.DesignStudioService,
        document_studio_service_1.DocumentStudioService,
        template_studio_service_1.TemplateStudioService,
        customer_service_1.CustomerService,
        otp_service_1.OtpService])
], JobSearchService);
//# sourceMappingURL=job-search.service.js.map