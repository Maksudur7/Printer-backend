import { Module } from '@nestjs/common';
import { KioskService } from './kiosk.service';
import { KioskController, KiosksController } from './kiosk.controller';
import { ReportsModule } from '../reports/reports.module';

@Module({
  imports: [ReportsModule],
  controllers: [KioskController, KiosksController],
  providers: [KioskService],
})
export class KioskModule {}
