import {
  BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException,
  Param, ParseUUIDPipe, Patch, Post, UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { normalizeBdPhoneNumber } from '../../common/utils/phone.util';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { Roles, RolesGuard } from '../../shared/guards/roles.guard';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { PrismaService } from '../../shared/prisma/prisma.service';

export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'JOINED', 'CLOSED'];

/** Shop owners asking to join, from the public /for-shops page. */
@Injectable()
export class ShopLeadsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(body: Record<string, unknown>) {
    const text = (key: string, max: number, missing?: string) => {
      const value = String(body?.[key] ?? '').trim().slice(0, max);
      if (missing && value.length < 2) throw new BadRequestException(missing);
      return value;
    };
    const lead = {
      shopName: text('shopName', 120, 'দোকানের নাম লিখুন'),
      ownerName: text('ownerName', 120, 'আপনার নাম লিখুন'),
      area: text('area', 200, 'দোকানের এলাকা লিখুন'),
      phone: normalizeBdPhoneNumber(String(body?.phone ?? '')),
      note: text('note', 500) || null,
    };
    // The first request is kept: anyone could type someone else's number.
    // The answer is the same either way, so it never tells who applied.
    await this.prisma.shopLead.upsert({
      where: { phone: lead.phone }, create: lead, update: {},
    });
    return { success: true };
  }

  list() {
    return this.prisma.shopLead.findMany({ orderBy: { createdAt: 'desc' }, take: 300 });
  }

  async setStatus(id: string, status: unknown) {
    if (!LEAD_STATUSES.includes(String(status))) {
      throw new BadRequestException('Unknown status');
    }
    const lead = await this.prisma.shopLead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException('আবেদনটি পাওয়া যায়নি');
    return this.prisma.shopLead.update({ where: { id }, data: { status: String(status) } });
  }
}

@Controller('v1/shop-leads')
export class ShopLeadsController {
  constructor(private readonly leads: ShopLeadsService) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  create(@Body() body: any) {
    return this.leads.create(body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get()
  list() {
    return this.leads.list();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch(':id')
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() body: any) {
    return this.leads.setStatus(id, body?.status);
  }
}

@Module({
  imports: [PrismaModule],
  controllers: [ShopLeadsController],
  providers: [ShopLeadsService],
})
export class ShopLeadsModule {}
