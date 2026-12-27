import { Injectable, BadRequestException, Logger, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../shared/prisma/prisma.service';

const LIFETIME_MS = 5 * 60_000;
const RESEND_AFTER_MS = 60_000;
const MAX_ATTEMPTS = 5;

/** A public site must never hand the code back to whoever asked. */
function isLocalSite(): boolean {
  return (process.env.FRONTEND_URL || 'http://localhost:3000').split(',').every((url) => {
    try {
      const host = new URL(url.trim()).hostname;
      return host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' ||
        /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d+(\.\d+){0,2}$/.test(host);
    } catch {
      return false;
    }
  });
}

/**
 * Phone OTP for job search/reprint privacy.
 * - 6-digit code, hashed, kept in the database (5 min), max 5 attempts,
 *   1 request / 60s / phone.
 * - SMS via env webhook (SMS_WEBHOOK_URL POST {phone,message}); without it,
 *   honest not-configured error unless OTP_DEV_MODE=true on a local site
 *   (code returned in response and logged).
 * - Verified phone gets a 15-min HMAC search token.
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  /** Used only without a database (unit tests). */
  private memory = new Map<string, any>();

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  private get rows(): any {
    const table = (this.prisma as any)?.otpCode;
    if (table) return table;
    const memory = this.memory;
    return {
      findUnique: async ({ where }: any) => memory.get(where.phone) ?? null,
      upsert: async ({ where, create, update }: any) => {
        memory.set(where.phone, memory.has(where.phone)
          ? { ...memory.get(where.phone), ...update } : create);
      },
      updateMany: async ({ where }: any) => {
        const row = memory.get(where.phone);
        if (!row || row.attempts >= where.attempts.lt) return { count: 0 };
        row.attempts += 1;
        return { count: 1 };
      },
      deleteMany: async ({ where }: any) =>
        ({ count: where.phone && memory.delete(where.phone) ? 1 : 0 }),
    };
  }

  private secret() {
    const secret = process.env.OTP_SECRET || process.env.JWT_SECRET;
    if (secret) return secret;
    if (process.env.NODE_ENV === 'production') {
      throw new Error('OTP_SECRET or JWT_SECRET is required in production');
    }
    return 'dev-only-change-me';
  }
  private hash(phone: string, code: string) {
    return crypto.createHmac('sha256', this.secret()).update(`${phone}.${code}`).digest('hex');
  }

  async requestOtp(phone: string) {
    const now = Date.now();
    await this.rows.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
    const prev = await this.rows.findUnique({ where: { phone } });
    if (prev && now - new Date(prev.requestedAt).getTime() < RESEND_AFTER_MS) {
      throw new BadRequestException('OTP already sent; wait 60 seconds');
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const fresh = {
      hash: this.hash(phone, code), attempts: 0,
      expiresAt: new Date(now + LIFETIME_MS), requestedAt: new Date(now),
    };
    await this.rows.upsert({ where: { phone }, create: { phone, ...fresh }, update: fresh });
    const forget = () => this.rows.deleteMany({ where: { phone } });

    const webhook = process.env.SMS_WEBHOOK_URL;
    if (webhook) {
      let res: Response;
      try {
        res = await fetch(webhook, { method: 'POST', headers: { 'Content-Type': 'application/json',
          ...(process.env.SMS_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.SMS_WEBHOOK_TOKEN}` } : {}) },
          body: JSON.stringify({ phone, message: `SmartPrint OTP: ${code} (5 min)` }),
          signal: AbortSignal.timeout(10000) });
      } catch {
        await forget();
        throw new BadRequestException('SMS sending failed');
      }
      if (!res.ok) {
        await forget();
        throw new BadRequestException('SMS sending failed');
      }
      return { success: true, message: 'OTP sent via SMS' };
    }
    if (process.env.OTP_DEV_MODE === 'true' && process.env.NODE_ENV !== 'production' &&
        isLocalSite()) {
      this.logger.warn(`OTP_DEV_MODE code for ${phone}: ${code}`);
      return { success: true, message: 'OTP generated (dev mode)', devCode: code };
    }
    await forget();
    throw new BadRequestException('SMS OTP is not configured (set SMS_WEBHOOK_URL) or use customer PIN');
  }

  async verifyOtp(phone: string, code: string): Promise<string> {
    const rec = await this.rows.findUnique({ where: { phone } });
    if (!rec || new Date(rec.expiresAt).getTime() < Date.now()) {
      throw new BadRequestException('OTP expired; request a new one');
    }
    // Counted in one step, so parallel guesses cannot share an attempt.
    const counted = await this.rows.updateMany({
      where: { phone, attempts: { lt: MAX_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (!counted.count) throw new BadRequestException('Too many OTP attempts');
    const a = Buffer.from(rec.hash); const b = Buffer.from(this.hash(phone, String(code || '')));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new BadRequestException('Wrong OTP');
    }
    // Only the caller who removes the row gets the token.
    const used = await this.rows.deleteMany({ where: { phone, hash: rec.hash } });
    if (!used.count) throw new BadRequestException('OTP expired; request a new one');
    return this.issueToken(phone);
  }

  issueToken(phone: string): string {
    const exp = Math.floor(Date.now() / 1000) + 15 * 60;
    const payload = Buffer.from(JSON.stringify({ phone, exp })).toString('base64url');
    const sig = crypto.createHmac('sha256', this.secret()).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  /** Returns verified phone or null. */
  verifyToken(token?: string): string | null {
    if (!token) return null;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = crypto.createHmac('sha256', this.secret()).update(payload).digest('base64url');
    const a = Buffer.from(expected); const b = Buffer.from(sig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
      if (data.exp < Math.floor(Date.now() / 1000)) return null;
      return data.phone;
    } catch { return null; }
  }
}
