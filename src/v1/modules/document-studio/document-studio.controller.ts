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
import { DocumentStudioService } from './document-studio.service';
import { CreateDocumentJobDto } from './dto/create-document-job.dto';
import { ReprintDocumentJobDto } from './dto/reprint-document-job.dto';
import { IdempotencyInterceptor } from '../../common/idempotency.interceptor';
import { OrderAccessGuard, withOrderKey } from '../../shared/guards/order-access';

@Controller('v1/document-studio')
export class DocumentStudioController {
  constructor(private readonly documentStudioService: DocumentStudioService) {}

  @Throttle(CUSTOMER_STEP)
  @UseInterceptors(IdempotencyInterceptor)
  @Post('jobs')
  @HttpCode(HttpStatus.CREATED)
  async createJob(@Body() dto: CreateDocumentJobDto) {
    return withOrderKey(await this.documentStudioService.createDocumentJob(dto));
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
    return this.documentStudioService.uploadOutput(jobId, req.kiosk?.deviceId, file, kind);
  }

  // Re-render is an operator action, not public (expensive render).
  @UseGuards(KioskOrAdminGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('render/:jobId')
  @HttpCode(HttpStatus.OK)
  async renderJob(@Param('jobId') jobId: string) {
    return this.documentStudioService.triggerRender(jobId);
  }

  @Get('token/:token')
  async getByToken(@Param('token') token: string) {
    return this.documentStudioService.findByToken(token);
  }

  @UseGuards(OrderAccessGuard)
  @Get('job/:jobId')
  async getById(@Param('jobId') jobId: string) {
    return this.documentStudioService.findByIdPublic(jobId);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseInterceptors(IdempotencyInterceptor)
  @Post('reprint/:token')
  @HttpCode(HttpStatus.OK)
  async reprint(
    @Param('token') token: string,
    @Body() dto: ReprintDocumentJobDto,
  ) {
    return withOrderKey(await this.documentStudioService.reprint(token, dto));
  }

  @Get('types')
  async getTypes() {
    return this.documentStudioService.getTypes();
  }
}
