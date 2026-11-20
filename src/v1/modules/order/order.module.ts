import { Module } from '@nestjs/common';
import { OrderService } from './order.service';
import { OrderController } from './order.controller';
import { PrintGatewayModule } from '../print-gateway/print-gateway.module';

@Module({
  imports: [PrintGatewayModule],
  controllers: [OrderController],
  providers: [OrderService],
})
export class OrderModule {}
