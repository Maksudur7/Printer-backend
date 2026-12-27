import { Controller, Get, Post, Query, Body, Headers, HttpCode, HttpStatus, BadRequestException, UseInterceptors } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JobSearchService } from './job-search.service';
import { OtpService } from './otp.service';
import { ReprintUnifiedDto } from './dto/reprint-unified.dto';
import { normalizeBdPhoneNumber } from '../../common/utils/phone.util';
import { IdempotencyInterceptor } from '../../common/idempotency.interceptor';
import { withOrderKey } from '../../shared/guards/order-access';

@Controller('v1/search')
export class JobSearchController {
  constructor(
    private readonly jobSearchService: JobSearchService,
    private readonly otp: OtpService,
  ) {}

  // PIN via x-customer-pin header (preferred: query strings land in
  // logs/proxies). ?pin= still accepted for old clients — deprecated.
  // POST /v1/search with { q, pin } body also works (see below).
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Get()
  async search(@Query('q') query: string, @Query('pin') pin?: string,
               @Headers('x-search-token') token?: string,
               @Headers('x-customer-pin') pinHeader?: string) {
    return this.jobSearchService.search(query, { pin: pinHeader || pin, token });
  }

  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post()
  @HttpCode(HttpStatus.OK)
  async searchPost(
    @Body() body: { q?: string; query?: string; pin?: string },
    @Headers('x-search-token') token?: string,
    @Headers('x-customer-pin') pinHeader?: string,
  ) {
    const q = body?.q || body?.query;
    if (!q) throw new BadRequestException('q is required');
    return this.jobSearchService.search(q, { pin: pinHeader || body?.pin, token });
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  async requestOtp(@Body() body: { phone: string }) {
    if (!body?.phone) throw new BadRequestException('Phone required');
    return this.otp.requestOtp(normalizeBdPhoneNumber(body.phone));
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(@Body() body: { phone: string; code: string }) {
    if (!body?.phone || !body?.code) throw new BadRequestException('Phone and code required');
    const token = await this.otp.verifyOtp(normalizeBdPhoneNumber(body.phone), body.code);
    return { success: true, searchToken: token, expiresInSeconds: 900 };
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseInterceptors(IdempotencyInterceptor)
  @Post('reprint')
  @HttpCode(HttpStatus.OK)
  async reprint(@Body() dto: ReprintUnifiedDto) {
    return withOrderKey(await this.jobSearchService.reprint(dto));
  }
}
