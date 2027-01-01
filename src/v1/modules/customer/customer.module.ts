import { Module } from '@nestjs/common';
import { CustomerController } from './customer.controller';
import { CustomerService } from './customer.service';
import { CustomerDataService } from './customer-data.service';

@Module({
  controllers: [CustomerController],
  providers: [CustomerService, CustomerDataService],
  exports: [CustomerService],
})
export class CustomerModule {}
