import { Module } from '@nestjs/common';
import { PhotoStudioController } from './photo-studio.controller';
import { PhotoStudioService } from './photo-studio.service';
import { CustomerModule } from '../customer/customer.module';
import { PrintGatewayModule } from '../print-gateway/print-gateway.module';

@Module({
  imports: [CustomerModule, PrintGatewayModule],
  controllers: [PhotoStudioController],
  providers: [PhotoStudioService],
  exports: [PhotoStudioService],
})
export class PhotoStudioModule {}
