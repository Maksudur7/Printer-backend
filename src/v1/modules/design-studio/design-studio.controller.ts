import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { CUSTOMER_STEP } from '../../common/client-ip';
import { KioskAuthGuard, KioskOrAdminGuard } from '../../shared/guards/kiosk-auth.guard';
import { DesignStudioService } from './design-studio.service';
import { CreateDesignJobDto } from './dto/create-design-job.dto';
import { ReprintDesignJobDto } from './dto/reprint-design-job.dto';
import { IdempotencyInterceptor } from '../../common/idempotency.interceptor';
import { OrderAccessGuard, withOrderKey } from '../../shared/guards/order-access';

@Controller('v1/design-studio')
export class DesignStudioController {
  constructor(private readonly designStudioService: DesignStudioService) {}

  @Throttle(CUSTOMER_STEP)
  @UseInterceptors(IdempotencyInterceptor)
  @Post('jobs')
  @HttpCode(HttpStatus.CREATED)
  async createJob(@Body() dto: CreateDesignJobDto) {
    return withOrderKey(await this.designStudioService.createDesignJob(dto));
  }

  // Agent -> backend rendered output upload (no shared filesystem).
  @UseGuards(KioskAuthGuard)
  @Post('job/:jobId/output')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }))
  async uploadOutput(@Param('jobId') jobId: string,
                     @UploadedFile() file: Express.Multer.File,
                     @Body('kind') kind: string,
                     @Req() req: any) {
    return this.designStudioService.uploadOutput(jobId, req.kiosk?.deviceId, file, kind);
  }

  // Re-render is an operator action, not public (expensive render).
  @UseGuards(KioskOrAdminGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('render/:jobId')
  @HttpCode(HttpStatus.OK)
  async renderJob(@Param('jobId') jobId: string) {
    return this.designStudioService.triggerRender(jobId);
  }

  @Get('token/:token')
  async getByToken(@Param('token') token: string) {
    return this.designStudioService.findByToken(token);
  }

  @UseGuards(OrderAccessGuard)
  @Get('job/:jobId')
  async getById(@Param('jobId') jobId: string) {
    return this.designStudioService.findByIdPublic(jobId);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseInterceptors(IdempotencyInterceptor)
  @Post('reprint/:token')
  @HttpCode(HttpStatus.OK)
  async reprint(
    @Param('token') token: string,
    @Body() dto: ReprintDesignJobDto,
  ) {
    return withOrderKey(await this.designStudioService.reprint(token, dto));
  }

  @Get('templates')
  async getTemplates() {
    return this.designStudioService.getTemplates();
  }
}
