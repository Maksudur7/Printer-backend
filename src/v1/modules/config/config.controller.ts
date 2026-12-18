import { Controller, Get, Post, Patch, Body, Query, UseGuards } from '@nestjs/common';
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

  // Public: { unit:'days', stagingDays:1, originalsDays:7,
  // processedDays:30, sheetsDays:30, thumbnailsDays:30,
  // designsDays:90, documentsDays:90, backupsDays:30 }
  // (values reflect env overrides; same constants the cron enforces)
  @Get('retention')
  getRetention() {
    return this.configService.retention();
  }

  // Public home banner/offer: { title, text, active }
  // (also included in GET /v1/pricing and GET /v1/config)
  @Get('banner')
  getBanner() {
    return this.configService.banner();
  }

  // Admin price/service/banner page: one endpoint for every field.
  // Body: flat prices + designPrices{} + documentPrices{} +
  // services{photo,upload,design,document,templates,suit} +
  // banner{title,text,active} (see ConfigService). POST kept for
  // existing clients; PATCH is the same update.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post()
  updateConfig(@Body() data: Record<string, unknown>) {
    return this.configService.update(data);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch()
  patchConfig(@Body() data: Record<string, unknown>) {
    return this.configService.update(data);
  }
}

/** Public display pricing: the frontend must show these server numbers,
 *  never its own hardcoded copy. Charging uses the same table.
 *  ?kiosk=<deviceId> returns that shop's prices + paymentMethods. */
@Controller('v1/pricing')
export class PricingController {
  constructor(private readonly configService: ConfigService) {}

  @Get()
  getPricing(@Query('kiosk') kiosk?: string) {
    return this.configService.pricing(kiosk);
  }
}
