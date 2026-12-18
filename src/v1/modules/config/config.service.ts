import { BadRequestException, Injectable } from '@nestjs/common';
import { buildPricingTable } from './pricing';
import {
  DESIGN_PRICE_COLUMNS,
  DOCUMENT_PRICE_COLUMNS,
  SERVICE_COLUMNS,
  SERVICE_NAMES,
  ServiceName,
  resolveAppConfig,
  seedConfigData,
} from './app-config';
import { retentionPolicy } from '../../common/retention';
import { PrismaService } from '../../shared/prisma/prisma.service';

/**
 * Single-row admin configuration. GET returns the flat row plus nested
 * `designPrices` / `documentPrices` / `services` / `banner` views so the
 * admin page and the public frontend share one simple contract.
 * Update accepts flat columns AND/OR the nested shapes:
 *   { bwPrice, colorPrice, photo4RPrice, visitingCard100, paperThreshold,
 *     designPrices: { VISITING_CARD: 3, ... },
 *     documentPrices: { CV_RESUME: 60, ... },
 *     services: { photo: true, suit: false, ... },
 *     banner: { title, text, active } }
 * Flat aliases priceDesignVisitingCard / photoEnabled / bannerTitle
 * are also accepted. Unknown keys are ignored (whitelist below).
 */
@Injectable()
export class ConfigService {
  constructor(private prisma: PrismaService) {}

  private present(row: any) {
    const resolved = resolveAppConfig(row);
    return {
      ...row,
      designPrices: resolved.designPrices,
      documentPrices: resolved.documentPrices,
      services: resolved.services,
      banner: resolved.banner,
    };
  }

  async get() {
    let config = await this.prisma.config.findFirst();
    if (!config) {
      // First creation seeds DB prices from env/defaults exactly once;
      // after this the DB row is authoritative.
      config = await this.prisma.config.create({
        data: seedConfigData() as any,
      });
    }
    return this.present(config);
  }

  /** Server price table for display (GET /v1/pricing). Same numbers the
   *  order flows charge; includes services + banner for the home page. */
  async pricing() {
    const config = await Promise.race([
      this.prisma.config.findFirst().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    return buildPricingTable(config);
  }

  /** Public home banner/offer (GET /v1/config/banner). */
  async banner() {
    const config = await this.prisma.config.findFirst().catch(() => null);
    return resolveAppConfig(config).banner;
  }

  retention() {
    return retentionPolicy();
  }

  async update(data: any) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new BadRequestException('Config update body must be an object');
    }
    const out: Record<string, unknown> = {};
    const price = (v: any, label: string) => {
      if (v === undefined) return undefined;
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0 || n > 100000) {
        throw new BadRequestException(
          `${label} must be a number greater than 0 and at most 100000`,
        );
      }
      return Math.round(n * 100) / 100;
    };
    const bool = (v: any, label: string) => {
      if (v === undefined) return undefined;
      if (typeof v !== 'boolean') {
        throw new BadRequestException(`${label} must be true or false`);
      }
      return v;
    };
    const text = (v: any, label: string, max: number) => {
      if (v === undefined) return undefined;
      if (typeof v !== 'string' || v.length > max) {
        throw new BadRequestException(
          `${label} must be a string of at most ${max} characters`,
        );
      }
      return v.trim();
    };
    const set = (key: string, v: unknown) => {
      if (v !== undefined) out[key] = v;
    };

    set('bwPrice', price(data.bwPrice, 'bwPrice'));
    set('colorPrice', price(data.colorPrice, 'colorPrice'));
    set('photo4RPrice', price(data.photo4RPrice, 'photo4RPrice'));
    set('visitingCard100', price(data.visitingCard100, 'visitingCard100'));
    if (data.paperThreshold !== undefined) {
      const threshold = Number(data.paperThreshold);
      if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
        throw new BadRequestException('paperThreshold must be between 0 and 100');
      }
      out.paperThreshold = Math.floor(threshold);
    }

    for (const [svc, column] of Object.entries(DESIGN_PRICE_COLUMNS)) {
      set(column, price(data.designPrices?.[svc], `designPrices.${svc}`));
      set(column, price(data[column], column));
    }
    for (const [doc, column] of Object.entries(DOCUMENT_PRICE_COLUMNS)) {
      set(column, price(data.documentPrices?.[doc], `documentPrices.${doc}`));
      set(column, price(data[column], column));
    }
    // visitingCard100 <-> per-card price stay in sync (legacy mirror).
    if (out.priceDesignVisitingCard !== undefined && data.visitingCard100 === undefined) {
      out.visitingCard100 =
        Math.round((out.priceDesignVisitingCard as number) * 10000) / 100;
    } else if (
      out.visitingCard100 !== undefined &&
      out.priceDesignVisitingCard === undefined
    ) {
      out.priceDesignVisitingCard =
        Math.round(((out.visitingCard100 as number) / 100) * 10000) / 10000;
    }

    for (const name of SERVICE_NAMES as ServiceName[]) {
      const column = SERVICE_COLUMNS[name];
      set(column, bool(data.services?.[name], `services.${name}`));
      set(column, bool(data[column], column));
    }

    set('bannerTitle', text(data.banner?.title, 'banner.title', 120));
    set('bannerText', text(data.banner?.text, 'banner.text', 500));
    set('bannerActive', bool(data.banner?.active, 'banner.active'));
    set('bannerTitle', text(data.bannerTitle, 'bannerTitle', 120));
    set('bannerText', text(data.bannerText, 'bannerText', 500));
    set('bannerActive', bool(data.bannerActive, 'bannerActive'));

    if (!Object.keys(out).length) {
      throw new BadRequestException('No recognised config fields to update');
    }
    const config = await this.get();
    const updated = await this.prisma.config.update({
      where: { id: config.id },
      data: out as any,
    });
    return this.present(updated);
  }
}
