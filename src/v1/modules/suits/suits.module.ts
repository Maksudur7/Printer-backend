import { Module } from '@nestjs/common';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { SuitsController } from './suits.controller';
import { SuitsService } from './suits.service';

@Module({
  imports: [PrismaModule],
  controllers: [SuitsController],
  providers: [SuitsService],
})
export class SuitsModule {}
