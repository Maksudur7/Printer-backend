import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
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

@Module({
  imports: [
    ScheduleModule.forRoot(),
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
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
