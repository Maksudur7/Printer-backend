import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

/**
 * Object-storage abstraction.
 * - Default: local disk under uploads/ (dev / single-server pilot).
 * - If S3_BUCKET + S3_ACCESS_KEY + S3_SECRET_KEY set: S3-compatible
 *   (AWS S3 / Cloudflare R2 / MinIO) via SigV4, no SDK dependency.
 * Downloads are signed + expiring; /uploads is NOT publicly served.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly uploadsDir = path.resolve(process.cwd(), process.env.UPLOADS_DIR || 'uploads');

  constructor() {
    if (!this.s3Configured() && !fs.existsSync(this.uploadsDir)) {
      fs.mkdirSync(this.uploadsDir, { recursive: true });
    }
  }

  s3Configured(): boolean {
    return !!(process.env.S3_BUCKET && process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY);
  }

  private s3() {
    return {
      bucket: process.env.S3_BUCKET!,
      key: process.env.S3_ACCESS_KEY!,
      secret: process.env.S3_SECRET_KEY!,
      region: process.env.S3_REGION || 'auto',
      endpoint: (process.env.S3_ENDPOINT || 'https://s3.amazonaws.com').replace(/\/$/, ''),
    };
  }

  private cleanKey(k: string): string {
    const clean = String(k).replace(/\\/g, '/').replace(/^\/+/, '').replace(/^uploads\//, '');
    if (clean.includes('..')) throw new Error('Invalid storage key');
    return clean;
  }

  async saveFile(relativeKey: string, buffer: Buffer, contentType = 'application/octet-stream'): Promise<string> {
    const key = this.cleanKey(relativeKey);
    if (this.s3Configured()) {
      const url = this.presign('PUT', key, 900);
      const res = await fetch(url, { method: 'PUT', body: buffer as any, headers: { 'Content-Type': contentType } });
      if (!res.ok) throw new Error(`S3 upload failed: ${res.status}`);
      this.logger.log(`Saved to S3: ${key}`);
      return key;
    }
    const fullPath = path.resolve(this.uploadsDir, key);
    if (!fullPath.startsWith(this.uploadsDir + path.sep)) throw new Error('Invalid storage key');
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buffer);
    return key;
  }

  /** Read a stored object's bytes (local disk or S3). */
  async readFile(relativeKey: string): Promise<Buffer> {
    const key = this.cleanKey(relativeKey);
    if (this.s3Configured()) {
      const res = await fetch(this.presign('GET', key, 300));
      if (!res.ok) throw new Error(`S3 download failed: ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    }
    return fs.promises.readFile(this.localPath(key));
  }

  /** Delete one stored object. Deleting what is already gone is fine. */
  async deleteFile(relativeKey: string): Promise<void> {
    const key = this.cleanKey(relativeKey);
    if (!key) throw new Error('Invalid storage key');
    if (this.s3Configured()) {
      const res = await fetch(this.presign('DELETE', key, 300), { method: 'DELETE' });
      if (!res.ok && res.status !== 404) throw new Error(`S3 delete failed: ${res.status}`);
      return;
    }
    await fs.promises.rm(this.localPath(key), { force: true });
  }

  fileExists(relativeKey: string): boolean {
    if (this.s3Configured()) return true;
    return fs.existsSync(path.resolve(this.uploadsDir, this.cleanKey(relativeKey)));
  }

  localPath(relativeKey: string): string {
    const full = path.resolve(this.uploadsDir, this.cleanKey(relativeKey));
    if (full !== this.uploadsDir && !full.startsWith(this.uploadsDir + path.sep)) {
      throw new Error('Invalid storage key');
    }
    return full;
  }

  /**
   * Signed expiring download URL. `scopeKioskId` binds the signature
   * to one shop: the scope is inside the HMAC, so it cannot be
   * swapped for another shop, and FilesController additionally
   * checks the file actually belongs to that shop (and that a
   * presented x-device-id matches). URLs minted without a scope
   * (legacy / template assets) keep verifying as before.
   */
  getSignedUrl(relativeKey: string, ttlSeconds = 3600, scopeKioskId?: string | null): string {
    const key = this.cleanKey(relativeKey);
    if (this.s3Configured()) return this.presign('GET', key, ttlSeconds);
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const scope = String(scopeKioskId || '').trim();
    const sig = this.localSig(key, exp, scope || undefined);
    const base = (process.env.BACKEND_URL || process.env.APP_URL || 'http://localhost:5000').trim().replace(/\/$/, '');
    const scopeParam = scope ? `&scope=${encodeURIComponent(scope)}` : '';
    return `${base}/v1/files/download?key=${encodeURIComponent(key)}&exp=${exp}${scopeParam}&sig=${sig}`;
  }

  getFileUrl(relativeKey: string): string {
    return this.getSignedUrl(relativeKey);
  }

  private localSig(key: string, exp: number, scope?: string): string {
    const secret = process.env.FILE_SIGNING_SECRET || process.env.JWT_SECRET;
    const payload = scope ? `${key}.${exp}.${scope}` : `${key}.${exp}`;
    if (!secret) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('FILE_SIGNING_SECRET or JWT_SECRET is required in production');
      }
      return crypto.createHmac('sha256', 'dev-only-change-me')
        .update(payload).digest('hex');
    }
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  }

  verifyLocalSig(key: string, exp: number, sig: string, scope?: string | null): boolean {
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
    let clean: string;
    try { clean = this.cleanKey(key); } catch { return false; }
    if (!clean) return false;
    const expected = this.localSig(clean, exp, String(scope || '').trim() || undefined);
    const a = Buffer.from(expected); const b = Buffer.from(String(sig || ''));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  private presign(method: 'GET' | 'PUT' | 'DELETE', key: string, ttl: number): string {
    const { bucket, key: access, secret, region, endpoint } = this.s3();
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const date = amzDate.slice(0, 8);
    const host = new URL(endpoint).host;
    const uri = `/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
    const scope = `${date}/${region}/s3/aws4_request`;
    const params = new URLSearchParams({
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${access}/${scope}`,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': String(ttl),
      'X-Amz-SignedHeaders': 'host',
    });
    const canonical = [method, uri, params.toString(), `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const toSign = ['AWS4-HMAC-SHA256', amzDate, scope,
      crypto.createHash('sha256').update(canonical).digest('hex')].join('\n');
    const hmac = (k: Buffer | string, d: string) => crypto.createHmac('sha256', k).update(d).digest();
    const kSigning = hmac(hmac(hmac(hmac('AWS4' + secret, date), region), 's3'), 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(toSign).digest('hex');
    return `${endpoint}${uri}?${params.toString()}&X-Amz-Signature=${signature}`;
  }
}
