import { Module } from '@nestjs/common';
import { JobsController, ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { PrismaModule } from '../../shared/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ReportsController, JobsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
