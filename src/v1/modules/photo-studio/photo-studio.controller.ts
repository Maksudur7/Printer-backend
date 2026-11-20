import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Param,
  UseInterceptors,
  UploadedFile,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as path from 'path';
import * as fs from 'fs';
import { PhotoStudioService } from './photo-studio.service';
import { CreatePhotoJobDto } from './dto/create-photo-job.dto';
import { ReprintPhotoJobDto } from './dto/reprint-photo-job.dto';
import { UpdateSettingsDto } from './dto/update-settings.dto';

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

  @Post('process/:jobId')
  @HttpCode(HttpStatus.OK)
  async triggerProcess(@Param('jobId') jobId: string) {
    return this.photoStudioService.triggerProcessing(jobId);
  }

  @Get('job/:jobId')
  async getJobById(@Param('jobId') jobId: string) {
    return this.photoStudioService.findById(jobId);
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

  @Patch('settings/:jobId')
  async updateSettings(
    @Param('jobId') jobId: string,
    @Body() dto: UpdateSettingsDto,
  ) {
    return this.photoStudioService.updateSettings(jobId, dto);
  }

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
