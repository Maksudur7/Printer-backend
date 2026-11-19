import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { CustomerService } from './customer.service';
import { CreateCustomerDto } from './dto/create-customer.dto';

@Controller('v1/customers')
export class CustomerController {
  constructor(private readonly customerService: CustomerService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateCustomerDto) {
    return this.customerService.create(dto);
  }

  @Get('phone/:phone')
  async searchByPhone(@Param('phone') phone: string) {
    return this.customerService.searchByPhone(phone);
  }

  @Get(':id/jobs')
  async getCustomerJobs(@Param('id') id: string) {
    return this.customerService.getCustomerJobs(id);
  }

  @Get(':id/history')
  async getCustomerHistory(
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('serviceType') serviceType?: string,
  ) {
    return this.customerService.getCustomerHistory(
      id,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 10,
      serviceType,
    );
  }

  @Get(':id/export')
  async exportData(@Param('id') id: string) {
    return this.customerService.exportCustomerData(id);
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    return this.customerService.findById(id);
  }

  @Post('verify-pin')
  @HttpCode(HttpStatus.OK)
  async verifyPin(@Body() body: { phone: string; pin: string }) {
    return {
      success: await this.customerService.verifyCustomerPin(body.phone, body.pin),
    };
  }
}
