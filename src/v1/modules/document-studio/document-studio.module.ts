import { Module } from '@nestjs/common';
import { DocumentStudioController } from './document-studio.controller';
import { DocumentStudioService } from './document-studio.service';
import { CustomerModule } from '../customer/customer.module';
import { PrintGatewayModule } from '../print-gateway/print-gateway.module';

@Module({
  imports: [CustomerModule, PrintGatewayModule],
  controllers: [DocumentStudioController],
  providers: [DocumentStudioService],
  exports: [DocumentStudioService],
})
export class DocumentStudioModule {}
