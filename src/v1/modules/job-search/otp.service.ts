import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import * as crypto from 'crypto';

/**
 * Phone OTP for job search/reprint privacy.
 * - 6-digit code, hashed at rest (in-memory, 5 min), max 5 attempts,
 *   1 request / 60s / phone.
 * - SMS via env webhook (SMS_WEBHOOK_URL POST {phone,message}); without it,
 *   honest not-configured error unless OTP_DEV_MODE=true (local dev only,
 *   code returned in response and logged).
 * - Verified phone gets a 15-min HMAC search token.
 * Multi-instance deploy: move store to Redis/DB (documented gap).
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private store = new Map<string, { hash: string; exp: number; attempts: number; lastReq: number }>();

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
    // Bound the in-memory store: drop expired entries, cap size.
    for (const [k, v] of this.store) {
      if (v.exp < now) this.store.delete(k);
    }
    if (this.store.size > 10000) {
      throw new BadRequestException('OTP service busy; try again later');
    }
    const prev = this.store.get(phone);
    if (prev && now - prev.lastReq < 60_000) {
      throw new BadRequestException('OTP already sent; wait 60 seconds');
    }
    const code = String(crypto.randomInt(100000, 1000000));
    this.store.set(phone, { hash: this.hash(phone, code), exp: now + 5 * 60_000, attempts: 0, lastReq: now });
    const webhook = process.env.SMS_WEBHOOK_URL;
    if (webhook) {
      let res: Response;
      try {
        res = await fetch(webhook, { method: 'POST', headers: { 'Content-Type': 'application/json',
          ...(process.env.SMS_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.SMS_WEBHOOK_TOKEN}` } : {}) },
          body: JSON.stringify({ phone, message: `SmartPrint OTP: ${code} (5 min)` }),
          signal: AbortSignal.timeout(10000) });
      } catch {
        this.store.delete(phone);
        throw new BadRequestException('SMS sending failed');
      }
      if (!res.ok) {
        this.store.delete(phone);
        throw new BadRequestException('SMS sending failed');
      }
      return { success: true, message: 'OTP sent via SMS' };
    }
    if (process.env.OTP_DEV_MODE === 'true' && process.env.NODE_ENV !== 'production') {
      this.logger.warn(`OTP_DEV_MODE code for ${phone}: ${code}`);
      return { success: true, message: 'OTP generated (dev mode)', devCode: code };
    }
    this.store.delete(phone);
    throw new BadRequestException('SMS OTP is not configured (set SMS_WEBHOOK_URL) or use customer PIN');
  }

  verifyOtp(phone: string, code: string): string {
    const rec = this.store.get(phone);
    if (!rec || rec.exp < Date.now()) throw new BadRequestException('OTP expired; request a new one');
    if (++rec.attempts > 5) { this.store.delete(phone); throw new BadRequestException('Too many OTP attempts'); }
    const a = Buffer.from(rec.hash); const b = Buffer.from(this.hash(phone, String(code || '')));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new BadRequestException('Wrong OTP');
    }
    this.store.delete(phone);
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
