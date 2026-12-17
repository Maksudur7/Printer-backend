import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Param,
  Res,
  UseInterceptors,
  UploadedFile,
  HttpCode,
  HttpStatus,
  BadRequestException,
  UseGuards,
  Req,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as path from 'path';
import * as fs from 'fs';
import { PhotoStudioService } from './photo-studio.service';
import { Throttle } from '@nestjs/throttler';
import { CreatePhotoJobDto } from './dto/create-photo-job.dto';
import { ReprintPhotoJobDto } from './dto/reprint-photo-job.dto';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { KioskAuthGuard, KioskOrAdminGuard } from '../../shared/guards/kiosk-auth.guard';

const stagingUploadDir = path.resolve(process.cwd(), 'uploads', 'staging');
fs.mkdirSync(stagingUploadDir, { recursive: true });

@Controller('v1/photo-studio')
export class PhotoStudioController {
  constructor(private readonly photoStudioService: PhotoStudioService) {}

  @Post('upload')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('image', {
      storage: diskStorage({
        destination: stagingUploadDir,
        filename: (req, file, cb) => {
          const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
          const ext = path.extname(file.originalname) || '.jpg';
          cb(null, `photo_stage_${uniqueSuffix}${ext}`);
        },
      }),
      fileFilter: (req, file, cb) => {
        if (!file.mimetype.match(/\/(jpg|jpeg|png|webp|bmp)$/i)) {
          return cb(
            new BadRequestException('শুধুমাত্র JPG, JPEG, PNG, WEBP ফাইল গ্রহণযোগ্য'),
            false,
          );
        }
        cb(null, true);
      },
      limits: {
        fileSize: 20 * 1024 * 1024, // 20 MB max
      },
    }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreatePhotoJobDto,
  ) {
    return this.photoStudioService.createPhotoJob(dto, file);
  }

  // Agent -> backend rendered output upload (no shared filesystem).
  @UseGuards(KioskAuthGuard)
  @Post('job/:jobId/output')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }))
  async uploadOutput(@Param('jobId') jobId: string,
                     @UploadedFile() file: Express.Multer.File,
                     @Body('kind') kind: string | undefined,
                     @Body('needsReview') needsReview: string | undefined,
                     @Req() req: any) {
    // Agent contract (same as design/document): multipart file + kind
    // (sheet|processed|thumbnail), kiosk-secret auth. One file per call.
    return this.photoStudioService.uploadStudioOutput(
      jobId,
      req.kiosk?.deviceId,
      file,
      kind || 'sheet',
      needsReview === undefined ? undefined : needsReview === 'true',
    );
  }

  // ─── Operator review of AI-flagged photos (NEEDS_REVIEW) ────────────
  // Admin JWT sees every kiosk; a kiosk secret (x-kiosk-secret +
  // x-device-id for the list, job-derived for approve/reject) sees and
  // acts on only its own jobs.
  @UseGuards(KioskOrAdminGuard)
  @Get('review')
  async listNeedsReview(@Req() req: any) {
    return this.photoStudioService.listNeedsReview(req.kiosk?.deviceId);
  }

  @UseGuards(KioskOrAdminGuard)
  @Post('review/:jobId/approve')
  @HttpCode(HttpStatus.OK)
  async approveReviewJob(@Param('jobId') jobId: string, @Req() req: any) {
    return this.photoStudioService.approveReviewJob(jobId, req.kiosk?.deviceId);
  }

  @UseGuards(KioskOrAdminGuard)
  @Post('review/:jobId/reject')
  @HttpCode(HttpStatus.OK)
  async rejectReviewJob(
    @Param('jobId') jobId: string,
    @Body('reason') reason: string | undefined,
    @Req() req: any,
  ) {
    return this.photoStudioService.rejectReviewJob(
      jobId, req.kiosk?.deviceId,
      typeof reason === 'string' ? reason.slice(0, 500) : undefined);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('process/:jobId')
  @HttpCode(HttpStatus.OK)
  async triggerProcess(@Param('jobId') jobId: string) {
    return this.photoStudioService.triggerProcessing(jobId);
  }

  @Get('job/:jobId')
  async getJobById(@Param('jobId') jobId: string) {
    return this.photoStudioService.findByIdPublic(jobId);
  }

  @Get('token/:token')
  async getJobByToken(@Param('token') token: string) {
    return this.photoStudioService.findByToken(token);
  }

  @Post('reprint/:token')
  @HttpCode(HttpStatus.OK)
  async reprint(
    @Param('token') token: string,
    @Body() dto: ReprintPhotoJobDto,
  ) {
    return this.photoStudioService.reprint(token, dto);
  }

  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Patch('settings/:jobId')
  async updateSettings(
    @Param('jobId') jobId: string,
    @Body() dto: UpdateSettingsDto,
  ) {
    return this.photoStudioService.updateSettings(jobId, dto);
  }

  @Get('ai-health')
  async aiHealth() {
    return this.photoStudioService.getAiVisionHealth();
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('ai-process')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 12 * 1024 * 1024 },
    }),
  )
  async aiProcess(
    @UploadedFile() file: Express.Multer.File,
    @Res() res: Response,
    @Body('bg_color_hex') bg_color_hex?: string,
    @Body('backdrop_style') backdrop_style?: string,
    @Body('suit_type') suit_type?: string,
    @Body('target_width_px') target_width_px?: string,
    @Body('target_height_px') target_height_px?: string,
    @Body('auto_retouch') auto_retouch?: string,
    @Body('brightness') brightness?: string,
    @Body('contrast') contrast?: string,
    @Body('warmth') warmth?: string,
    @Body('sharpness') sharpness?: string,
    @Body('response_format') response_format?: string,
    @Body('preset') preset?: string,
    @Body('photo_type') photo_type?: string,
    @Body('copies') copies?: string,
    @Body('paper') paper?: string,
    @Body('include_debug') include_debug?: string,
  ) {
    const result = await this.photoStudioService.processPortraitViaAiDetailed(file, {
      bg_color_hex,
      backdrop_style,
      suit_type,
      target_width_px,
      target_height_px,
      auto_retouch,
      brightness,
      contrast,
      warmth,
      sharpness,
      response_format,
      preset,
      photo_type,
      copies,
      paper,
      include_debug,
    });
    for (const [k, v] of Object.entries(result.headers)) {
      if (v) res.setHeader(k, v);
    }
    if (result.json) {
      res.json(result.json);
      return;
    }
    res.setHeader('Content-Type', result.contentType || 'image/jpeg');
    res.send(result.buffer);
  }

  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('detect-face')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  async detectFace(@UploadedFile() file: Express.Multer.File) {
    return this.photoStudioService.detectFace(file);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('compose-sheet')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  async composeSheet(
    @UploadedFile() file: Express.Multer.File,
    @Body('layout') layoutJson?: string,
    @Body('drawBorder') drawBorder?: string,
  ) {
    const shouldDrawBorder = drawBorder !== 'false';
    return this.photoStudioService.composePrintSheet(file, layoutJson, shouldDrawBorder);
  }
}
