import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PaymentsRecheckService } from './payments-recheck.service';
import { RefundsService } from './refunds.service';
import { PaymentsController } from './payments.controller';
import { PrintGatewayModule } from '../print-gateway/print-gateway.module';

@Module({
  imports: [PrintGatewayModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, RefundsService, PaymentsRecheckService],
})
export class PaymentsModule {}
