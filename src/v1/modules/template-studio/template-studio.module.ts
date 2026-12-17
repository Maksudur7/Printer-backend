import { Module } from '@nestjs/common';
import { TemplateStudioController } from './template-studio.controller';
import { TemplateStudioService } from './template-studio.service';
import { CustomerModule } from '../customer/customer.module';
import { PrintGatewayModule } from '../print-gateway/print-gateway.module';

@Module({
  imports: [CustomerModule, PrintGatewayModule],
  controllers: [TemplateStudioController],
  providers: [TemplateStudioService],
  exports: [TemplateStudioService],
})
export class TemplateStudioModule {}
