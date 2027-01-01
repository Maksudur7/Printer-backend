import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { CUSTOMER_STEP } from '../../common/client-ip';
import { KioskOrAdminGuard } from '../../shared/guards/kiosk-auth.guard';
import { TemplateStudioService } from './template-studio.service';
import {
  CreateTemplateJobDto,
  ReprintTemplateJobDto,
} from './dto/create-template-job.dto';
import { IdempotencyInterceptor } from '../../common/idempotency.interceptor';
import { OrderAccessGuard, withOrderKey } from '../../shared/guards/order-access';

@Controller('v1/template-studio')
export class TemplateStudioController {
  constructor(private readonly templateStudioService: TemplateStudioService) {}

  @Throttle(CUSTOMER_STEP)
  @UseInterceptors(IdempotencyInterceptor)
  @Post('jobs')
  @HttpCode(HttpStatus.CREATED)
  async createJob(@Body() dto: CreateTemplateJobDto) {
    return withOrderKey(await this.templateStudioService.createTemplateJob(dto));
  }

  // Agent -> backend rendered output upload (no shared filesystem).
  // Kiosk secret (owning kiosk only) or admin JWT.
  @UseGuards(KioskOrAdminGuard)
  @Post('job/:jobId/output')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }),
  )
  async uploadOutput(
    @Param('jobId') jobId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('kind') kind: string,
    @Req() req: any,
  ) {
    return this.templateStudioService.uploadOutput(
      jobId,
      req.kiosk?.deviceId,
      file,
      kind || 'output',
    );
  }

  // Render (re)dispatch is an operator action, paid orders only.
  @UseGuards(KioskOrAdminGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('render/:jobId')
  @HttpCode(HttpStatus.OK)
  async renderJob(@Param('jobId') jobId: string, @Req() req: any) {
    return this.templateStudioService.triggerRender(
      jobId,
      req.kiosk?.deviceId,
    );
  }

  @Get('token/:token')
  async getByToken(@Param('token') token: string) {
    return this.templateStudioService.findByToken(token);
  }

  @UseGuards(OrderAccessGuard)
  @Get('job/:jobId')
  async getById(@Param('jobId') jobId: string) {
    return this.templateStudioService.findByIdPublic(jobId);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseInterceptors(IdempotencyInterceptor)
  @Post('reprint/:token')
  @HttpCode(HttpStatus.OK)
  async reprint(
    @Param('token') token: string,
    @Body() dto: ReprintTemplateJobDto,
  ) {
    return withOrderKey(await this.templateStudioService.reprint(token, dto));
  }
}
