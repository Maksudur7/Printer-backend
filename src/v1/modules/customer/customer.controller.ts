import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CustomerService } from './customer.service';
import { CustomerDataService } from './customer-data.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';

@Controller('v1/customers')
export class CustomerController {
  constructor(
    private readonly customerService: CustomerService,
    private readonly customerData: CustomerDataService,
  ) {}

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateCustomerDto) {
    return this.customerService.create(dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('phone/:phone')
  async searchByPhone(@Param('phone') phone: string) {
    return this.customerService.searchByPhone(phone);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('phone/:phone/summary')
  async dataSummary(@Param('phone') phone: string) {
    return this.customerData.summary(phone);
  }

  /** The customer asked for their data to be deleted. Cannot be undone. */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post(':id/erase')
  @HttpCode(HttpStatus.OK)
  async eraseData(@Param('id') id: string) {
    return this.customerData.erase(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get(':id/jobs')
  async getCustomerJobs(@Param('id') id: string) {
    return this.customerService.getCustomerJobs(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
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

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get(':id/export')
  async exportData(@Param('id') id: string) {
    return this.customerService.exportCustomerData(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get(':id')
  async findById(@Param('id') id: string) {
    return this.customerService.findById(id);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('verify-pin')
  @HttpCode(HttpStatus.OK)
  async verifyPin(@Body() body: { phone: string; pin: string }) {
    return {
      success: await this.customerService.verifyCustomerPin(body.phone, body.pin),
    };
  }
}
