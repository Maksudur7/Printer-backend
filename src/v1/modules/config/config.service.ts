import { BadRequestException, Injectable } from '@nestjs/common';
import { buildPricingTable } from './pricing';
import { retentionPolicy } from '../../common/retention';
import { PrismaService } from '../../shared/prisma/prisma.service';

@Injectable()
export class ConfigService {
  constructor(private prisma: PrismaService) {}

  async get() {
    try {
      let config = await this.prisma.config.findFirst();
      if (!config) {
        // Create default if not exists
        config = await this.prisma.config.create({
          data: { bwPrice: 2, colorPrice: 5, paperThreshold: 5 }
        });
      }
      return config;
    } catch (error: any) {
      console.error('Prisma Config Error:', error);
      throw new Error(`Prisma Error: ${error.message}`);
    }
  }

  /** Server price table for display (GET /v1/pricing). Same numbers the
   *  order flows charge; Config row drives print + photo base rates. */
  async pricing() {
    // Bounded wait: a dead/slow DB must not hang the customer's bill —
    // fall back to the same defaults the charging code uses.
    const config = await Promise.race([
      this.prisma.config.findFirst().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    return buildPricingTable(config);
  }

  /** Retention windows actually enforced by the cleanup cron, for
   *  frontend privacy copy (GET /v1/config/retention). */
  retention() {
    return retentionPolicy();
  }

  async update(data: any) {
    const price = (v: any, label: string) => {
      if (v === undefined) return undefined;
      const n = parseFloat(v);
      if (!Number.isFinite(n) || n <= 0 || n > 100000) {
        throw new BadRequestException(`${label} must be a number greater than 0 and at most 100000`);
      }
      return n;
    };
    const threshold = data.paperThreshold !== undefined
      ? parseInt(data.paperThreshold) : undefined;
    if (threshold !== undefined &&
        (!Number.isFinite(threshold) || threshold < 0 || threshold > 100)) {
      throw new BadRequestException('paperThreshold must be between 0 and 100');
    }
    const config = await this.get();
    return this.prisma.config.update({
      where: { id: config.id },
      data: {
        bwPrice: price(data.bwPrice, 'bwPrice'),
        colorPrice: price(data.colorPrice, 'colorPrice'),
        // Photo base rate was accepted by the DTO but silently dropped,
        // so admin edits never changed photo pricing.
        photo4RPrice: price(data.photo4RPrice, 'photo4RPrice'),
        visitingCard100: price(data.visitingCard100, 'visitingCard100'),
        paperThreshold: threshold,
      }
    });
  }
}
