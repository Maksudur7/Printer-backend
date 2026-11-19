import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { DocumentStudioService } from './document-studio.service';
import { CreateDocumentJobDto } from './dto/create-document-job.dto';
import { ReprintDocumentJobDto } from './dto/reprint-document-job.dto';

@Controller('v1/document-studio')
export class DocumentStudioController {
  constructor(private readonly documentStudioService: DocumentStudioService) {}

  @Post('jobs')
  @HttpCode(HttpStatus.CREATED)
  async createJob(@Body() dto: CreateDocumentJobDto) {
    return this.documentStudioService.createDocumentJob(dto);
  }

  @Post('render/:jobId')
  @HttpCode(HttpStatus.OK)
  async renderJob(@Param('jobId') jobId: string) {
    return this.documentStudioService.triggerRender(jobId);
  }

  @Get('token/:token')
  async getByToken(@Param('token') token: string) {
    return this.documentStudioService.findByToken(token);
  }

  @Get('job/:jobId')
  async getById(@Param('jobId') jobId: string) {
    return this.documentStudioService.findById(jobId);
  }

  @Post('reprint/:token')
  @HttpCode(HttpStatus.OK)
  async reprint(
    @Param('token') token: string,
    @Body() dto: ReprintDocumentJobDto,
  ) {
    return this.documentStudioService.reprint(token, dto);
  }

  @Get('types')
  async getTypes() {
    return this.documentStudioService.getTypes();
  }
}
