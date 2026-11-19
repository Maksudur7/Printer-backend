import { Module } from '@nestjs/common';
import { DesignStudioController } from './design-studio.controller';
import { DesignStudioService } from './design-studio.service';
import { CustomerModule } from '../customer/customer.module';
import { PrintGatewayModule } from '../print-gateway/print-gateway.module';

@Module({
  imports: [CustomerModule, PrintGatewayModule],
  controllers: [DesignStudioController],
  providers: [DesignStudioService],
  exports: [DesignStudioService],
})
export class DesignStudioModule {}
