import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { MonitoringInterceptor } from './v1/common/monitoring.interceptor';
import { MoneyInterceptor } from './v1/common/money.interceptor';
import { ratePerMinute } from './v1/common/client-ip';
import { AuditInterceptor } from './v1/common/audit.interceptor';
import { AuditModule } from './v1/common/audit.module';
import { PrismaExceptionFilter } from './v1/common/prisma-exception.filter';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { KioskModule } from './v1/modules/kiosk/kiosk.module';
import { OrderModule } from './v1/modules/order/order.module';
import { AuthModule } from './v1/modules/auth/auth.module';
import { PaymentsModule } from './v1/modules/payments/payments.module';
import { ConfigModule } from './v1/modules/config/config.module';
import { PrintGatewayModule } from './v1/modules/print-gateway/print-gateway.module';
import { CustomerModule } from './v1/modules/customer/customer.module';
import { PhotoStudioModule } from './v1/modules/photo-studio/photo-studio.module';
import { DesignStudioModule } from './v1/modules/design-studio/design-studio.module';
import { DocumentStudioModule } from './v1/modules/document-studio/document-studio.module';
import { JobSearchModule } from './v1/modules/job-search/job-search.module';
import { MaintenanceModule } from './v1/modules/maintenance/maintenance.module';
import { TemplatesModule } from './v1/modules/templates/templates.module';
import { TemplateStudioModule } from './v1/modules/template-studio/template-studio.module';
import { ReportsModule } from './v1/modules/reports/reports.module';
import { SuitsModule } from './v1/modules/suits/suits.module';
import { IssuesModule } from './v1/modules/issues/issues.module';
import { ShopLeadsModule } from './v1/modules/shop-leads/shop-leads.module';
import { PrismaModule } from './v1/shared/prisma/prisma.module';
import { StorageModule } from './v1/shared/storage/storage.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{
      ttl: 60000,  // 1 minute window
      limit: ratePerMinute(),
    }]),
    PrismaModule,
    AuditModule,
    StorageModule,
    KioskModule,
    OrderModule,
    AuthModule,
    PaymentsModule,
    ConfigModule,
    PrintGatewayModule, // WebSocket Gateway
    CustomerModule,     // Customer CRM & history
    PhotoStudioModule,  // AI Photo Studio
    DesignStudioModule, // Graphic Design Studio
    DocumentStudioModule, // Document Studio & WeasyPrint
    JobSearchModule,    // Unified Job Search & Reprint
    MaintenanceModule,  // Automated Backup, Retention & Recovery
    TemplatesModule,    // Template library (CV/application/letter/legal/official/design)
    TemplateStudioModule, // Template orders: paid -> agent render -> print
    ReportsModule,      // Day-end report, job history, queue estimate, shop accounts
    SuitsModule,
    IssuesModule,       // Customer problem reports
    ShopLeadsModule,    // Shops asking to join
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_FILTER,
      useClass: PrismaExceptionFilter,
    },
    {
      // Privacy-safe funnel/error webhooks (no-op when env unset).
      provide: APP_INTERCEPTOR,
      useClass: MonitoringInterceptor,
    },
    {
      // Prisma Decimal money -> plain 2dp numbers in JSON.
      provide: APP_INTERCEPTOR,
      useClass: MoneyInterceptor,
    },
    {
      // Admin audit trail for every admin mutation.
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
  ],
})
export class AppModule {}
