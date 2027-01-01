"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const schedule_1 = require("@nestjs/schedule");
const throttler_1 = require("@nestjs/throttler");
const core_1 = require("@nestjs/core");
const monitoring_interceptor_1 = require("./v1/common/monitoring.interceptor");
const money_interceptor_1 = require("./v1/common/money.interceptor");
const client_ip_1 = require("./v1/common/client-ip");
const audit_interceptor_1 = require("./v1/common/audit.interceptor");
const audit_module_1 = require("./v1/common/audit.module");
const prisma_exception_filter_1 = require("./v1/common/prisma-exception.filter");
const app_controller_1 = require("./app.controller");
const app_service_1 = require("./app.service");
const kiosk_module_1 = require("./v1/modules/kiosk/kiosk.module");
const order_module_1 = require("./v1/modules/order/order.module");
const auth_module_1 = require("./v1/modules/auth/auth.module");
const payments_module_1 = require("./v1/modules/payments/payments.module");
const config_module_1 = require("./v1/modules/config/config.module");
const print_gateway_module_1 = require("./v1/modules/print-gateway/print-gateway.module");
const customer_module_1 = require("./v1/modules/customer/customer.module");
const photo_studio_module_1 = require("./v1/modules/photo-studio/photo-studio.module");
const design_studio_module_1 = require("./v1/modules/design-studio/design-studio.module");
const document_studio_module_1 = require("./v1/modules/document-studio/document-studio.module");
const job_search_module_1 = require("./v1/modules/job-search/job-search.module");
const maintenance_module_1 = require("./v1/modules/maintenance/maintenance.module");
const templates_module_1 = require("./v1/modules/templates/templates.module");
const template_studio_module_1 = require("./v1/modules/template-studio/template-studio.module");
const reports_module_1 = require("./v1/modules/reports/reports.module");
const suits_module_1 = require("./v1/modules/suits/suits.module");
const issues_module_1 = require("./v1/modules/issues/issues.module");
const shop_leads_module_1 = require("./v1/modules/shop-leads/shop-leads.module");
const prisma_module_1 = require("./v1/shared/prisma/prisma.module");
const storage_module_1 = require("./v1/shared/storage/storage.module");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [
            schedule_1.ScheduleModule.forRoot(),
            throttler_1.ThrottlerModule.forRoot([{
                    ttl: 60000,
                    limit: (0, client_ip_1.ratePerMinute)(),
                }]),
            prisma_module_1.PrismaModule,
            audit_module_1.AuditModule,
            storage_module_1.StorageModule,
            kiosk_module_1.KioskModule,
            order_module_1.OrderModule,
            auth_module_1.AuthModule,
            payments_module_1.PaymentsModule,
            config_module_1.ConfigModule,
            print_gateway_module_1.PrintGatewayModule,
            customer_module_1.CustomerModule,
            photo_studio_module_1.PhotoStudioModule,
            design_studio_module_1.DesignStudioModule,
            document_studio_module_1.DocumentStudioModule,
            job_search_module_1.JobSearchModule,
            maintenance_module_1.MaintenanceModule,
            templates_module_1.TemplatesModule,
            template_studio_module_1.TemplateStudioModule,
            reports_module_1.ReportsModule,
            suits_module_1.SuitsModule,
            issues_module_1.IssuesModule,
            shop_leads_module_1.ShopLeadsModule,
        ],
        controllers: [app_controller_1.AppController],
        providers: [
            app_service_1.AppService,
            {
                provide: core_1.APP_GUARD,
                useClass: throttler_1.ThrottlerGuard,
            },
            {
                provide: core_1.APP_FILTER,
                useClass: prisma_exception_filter_1.PrismaExceptionFilter,
            },
            {
                provide: core_1.APP_INTERCEPTOR,
                useClass: monitoring_interceptor_1.MonitoringInterceptor,
            },
            {
                provide: core_1.APP_INTERCEPTOR,
                useClass: money_interceptor_1.MoneyInterceptor,
            },
            {
                provide: core_1.APP_INTERCEPTOR,
                useClass: audit_interceptor_1.AuditInterceptor,
            },
        ],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map