import { Module } from '@nestjs/common';
import { ConfigController, PricingController } from './config.controller';
import { ConfigService } from './config.service';
import { PrismaModule } from '../../shared/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ConfigController, PricingController],
  providers: [ConfigService],
  exports: [ConfigService]
})
export class ConfigModule {}
