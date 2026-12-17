import { Controller, Get, Post, Body, UseGuards } from '@nestjs/common';
import { ConfigService } from './config.service';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';

@Controller('v1/config')
export class ConfigController {
  constructor(private readonly configService: ConfigService) {}

  @Get()
  getConfig() {
    return this.configService.get();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post()
  updateConfig(@Body() data: { bwPrice?: number; colorPrice?: number; photo4RPrice?: number; visitingCard100?: number; paperThreshold?: number }) {
    return this.configService.update(data);
  }
}

/** Public display pricing: the frontend must show these server numbers,
 *  never its own hardcoded copy. Charging uses the same table. */
@Controller('v1/pricing')
export class PricingController {
  constructor(private readonly configService: ConfigService) {}

  @Get()
  getPricing() {
    return this.configService.pricing();
  }
}
