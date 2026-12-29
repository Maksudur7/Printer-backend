import { Module } from '@nestjs/common';
import { JobsController, ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ShopAccountsService } from './shop-accounts.service';
import { PrismaModule } from '../../shared/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ReportsController, JobsController],
  providers: [ReportsService, ShopAccountsService],
  exports: [ReportsService],
})
export class ReportsModule {}
