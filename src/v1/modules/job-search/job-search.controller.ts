import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JobSearchService } from './job-search.service';
import { ReprintUnifiedDto } from './dto/reprint-unified.dto';

@Controller('v1/search')
export class JobSearchController {
  constructor(private readonly jobSearchService: JobSearchService) {}

  @Get()
  async search(@Query('q') query: string) {
    return this.jobSearchService.search(query);
  }

  @Post('reprint')
  @HttpCode(HttpStatus.OK)
  async reprint(@Body() dto: ReprintUnifiedDto) {
    return this.jobSearchService.reprint(dto);
  }
}
