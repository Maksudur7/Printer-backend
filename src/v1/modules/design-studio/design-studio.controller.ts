import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { DesignStudioService } from './design-studio.service';
import { CreateDesignJobDto } from './dto/create-design-job.dto';
import { ReprintDesignJobDto } from './dto/reprint-design-job.dto';

@Controller('v1/design-studio')
export class DesignStudioController {
  constructor(private readonly designStudioService: DesignStudioService) {}

  @Post('jobs')
  @HttpCode(HttpStatus.CREATED)
  async createJob(@Body() dto: CreateDesignJobDto) {
    return this.designStudioService.createDesignJob(dto);
  }

  @Post('render/:jobId')
  @HttpCode(HttpStatus.OK)
  async renderJob(@Param('jobId') jobId: string) {
    return this.designStudioService.triggerRender(jobId);
  }

  @Get('token/:token')
  async getByToken(@Param('token') token: string) {
    return this.designStudioService.findByToken(token);
  }

  @Get('job/:jobId')
  async getById(@Param('jobId') jobId: string) {
    return this.designStudioService.findById(jobId);
  }

  @Post('reprint/:token')
  @HttpCode(HttpStatus.OK)
  async reprint(
    @Param('token') token: string,
    @Body() dto: ReprintDesignJobDto,
  ) {
    return this.designStudioService.reprint(token, dto);
  }

  @Get('templates')
  async getTemplates() {
    return this.designStudioService.getTemplates();
  }
}
