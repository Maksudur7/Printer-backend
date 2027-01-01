import {
  BadRequestException,
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Observable, lastValueFrom, of } from 'rxjs';
import * as crypto from 'crypto';
import * as fs from 'fs';
import { PrismaService } from '../shared/prisma/prisma.service';

/**
 * Idempotency for order creation (all service types + reprints) and
 * payment init.
 *
 * Client sends `Idempotency-Key: <key>` header and/or
 * `clientRequestId` in the body (multipart field for uploads).
 *  - Same key + same payload  -> original response replayed, the
 *    handler does not run again (no duplicate order/session).
 *  - Same key + other payload -> 409 IDEMPOTENCY_KEY_REUSED.
 *  - Same key while the first request is still running -> 409
 *    IDEMPOTENCY_IN_PROGRESS (retryable).
 *  - No key -> unchanged behaviour (backward compatible).
 *
 * Records live in the IdempotencyRecord table (unique scope+key,
 * scope includes route + kiosk/order/token so one shop's key can
 * never replay another shop's order). If that table/model is not
 * available yet (migration pending, unit tests), an in-process
 * store with identical semantics is used instead — single-instance
 * only, so the migration is still required for multi-instance.
 * Other DB errors fail closed with 503 (never create a possibly
 * duplicate order blind).
 *
 * Apply AFTER FileInterceptor on upload routes so body/file are
 * parsed: @UseInterceptors(FileInterceptor(...), IdempotencyInterceptor)
 */

const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

interface StoredRecord {
  requestHash: string;
  status: 'PENDING' | 'COMPLETED';
  responseJson?: unknown;
  expiresAt: number;
}

/** In-process fallback (migration pending / tests). */
const memoryStore = new Map<string, StoredRecord>();

export function clearIdempotencyMemoryStore(): void {
  memoryStore.clear();
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(',')}}`;
}

async function fileDigest(file: any): Promise<string | null> {
  if (!file) return null;
  const meta = `${file.originalname || ''}|${file.size || 0}|${file.mimetype || ''}`;
  try {
    if (file.buffer) {
      return `${meta}|${crypto.createHash('sha256').update(file.buffer).digest('hex')}`;
    }
    if (file.path && fs.existsSync(file.path)) {
      const hash = crypto.createHash('sha256');
      await new Promise<void>((resolve, reject) => {
        const stream = fs.createReadStream(file.path);
        stream.on('data', (chunk) => hash.update(chunk));
        stream.on('end', resolve);
        stream.on('error', reject);
      });
      return `${meta}|${hash.digest('hex')}`;
    }
  } catch {
    // Unreadable upload: fall back to metadata; the handler will
    // reject the file itself.
  }
  return meta;
}

/** Everything multer stored for this request, one field or several. */
function uploadedFiles(req: any): any[] {
  const many = req.files
    ? Array.isArray(req.files) ? req.files : Object.values(req.files).flat()
    : [];
  return [req.file, ...many].filter(Boolean);
}

function isMissingTableError(err: any): boolean {
  return ['P2021', 'P2022'].includes(err?.code);
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(@Optional() private readonly prisma?: PrismaService) {}

  private delegate(): any | null {
    const d = (this.prisma as any)?.idempotencyRecord;
    return d?.findUnique && d?.create ? d : null;
  }

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest();
    if (String(req.method || '').toUpperCase() !== 'POST') {
      return next.handle();
    }
    const headerKey = String(req.headers?.['idempotency-key'] || '').trim();
    const bodyKey = String(req.body?.clientRequestId || '').trim();
    if (headerKey && bodyKey && headerKey !== bodyKey) {
      throw new BadRequestException(
        'Idempotency-Key header and clientRequestId body field differ',
      );
    }
    const key = headerKey || bodyKey;
    if (!key) return next.handle();
    if (!KEY_PATTERN.test(key)) {
      throw new BadRequestException(
        'Idempotency key must be 1-128 chars of [A-Za-z0-9._:-]',
      );
    }

    const route = `${req.method} ${req.route?.path || req.url?.split('?')[0] || ''}`;
    const scopeId =
      req.body?.kioskId ||
      req.body?.orderId ||
      req.params?.orderId ||
      req.params?.token ||
      req.body?.token ||
      '';
    const scope = `${route}|${scopeId}`;

    const { clientRequestId: _omit, ...payload } = req.body || {};
    const uploads = uploadedFiles(req);
    const digests = await Promise.all(uploads.map(fileDigest));
    const digest = digests.length > 1 ? digests : (digests[0] ?? null);
    const requestHash = crypto
      .createHash('sha256')
      .update(
        stableStringify({ params: req.params || {}, payload, file: digest }),
      )
      .digest('hex');

    const existing = await this.lookup(scope, key);
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message:
            'This idempotency key was already used with a different payload',
        });
      }
      if (existing.status === 'PENDING') {
        throw new ConflictException({
          code: 'IDEMPOTENCY_IN_PROGRESS',
          retryable: true,
          message: 'The original request is still being processed; retry shortly',
        });
      }
      // Replay: a retried upload wrote its files a second time — remove them.
      for (const f of uploads) {
        if (f.path) fs.promises.unlink(f.path).catch(() => null);
      }
      req.idempotencyReplay = true;
      return of(existing.responseJson);
    }

    const claimed = await this.claim(scope, key, requestHash);
    if (!claimed) {
      // Lost a concurrent race: re-read and apply the same rules.
      const raced = await this.lookup(scope, key);
      if (raced && raced.requestHash !== requestHash) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message:
            'This idempotency key was already used with a different payload',
        });
      }
      if (raced?.status === 'COMPLETED') {
        req.idempotencyReplay = true;
        return of(raced.responseJson);
      }
      throw new ConflictException({
        code: 'IDEMPOTENCY_IN_PROGRESS',
        retryable: true,
        message: 'The original request is still being processed; retry shortly',
      });
    }

    try {
      const result = await lastValueFrom(next.handle());
      await this.complete(scope, key, result);
      return of(result);
    } catch (err) {
      // Failed attempt releases the key so the client can retry.
      await this.release(scope, key).catch(() => null);
      throw err;
    }
  }

  private async lookup(
    scope: string,
    key: string,
  ): Promise<StoredRecord | null> {
    const delegate = this.delegate();
    if (!delegate) return this.memoryLookup(scope, key);
    try {
      const row = await delegate.findUnique({
        where: { scope_key: { scope, key } },
      });
      if (!row) return null;
      if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) {
        await delegate
          .delete({ where: { scope_key: { scope, key } } })
          .catch(() => null);
        return null;
      }
      return {
        requestHash: row.requestHash,
        status: row.status,
        responseJson: row.responseJson,
        expiresAt: row.expiresAt ? new Date(row.expiresAt).getTime() : 0,
      };
    } catch (err) {
      if (isMissingTableError(err)) return this.memoryLookup(scope, key);
      throw new ServiceUnavailableException({
        code: 'IDEMPOTENCY_UNAVAILABLE',
        retryable: true,
        message: 'Order service is temporarily unavailable; please retry',
      });
    }
  }

  private memoryLookup(scope: string, key: string): StoredRecord | null {
    const id = `${scope}\n${key}`;
    const rec = memoryStore.get(id);
    if (!rec) return null;
    if (rec.expiresAt < Date.now()) {
      memoryStore.delete(id);
      return null;
    }
    return rec;
  }

  /** Returns false when a concurrent request claimed the key first. */
  private async claim(
    scope: string,
    key: string,
    requestHash: string,
  ): Promise<boolean> {
    const expiresAt = new Date(Date.now() + TTL_MS);
    const delegate = this.delegate();
    if (!delegate) {
      const id = `${scope}\n${key}`;
      if (memoryStore.has(id)) return false;
      memoryStore.set(id, {
        requestHash,
        status: 'PENDING',
        expiresAt: expiresAt.getTime(),
      });
      return true;
    }
    try {
      await delegate.create({
        data: { scope, key, requestHash, status: 'PENDING', expiresAt },
      });
      return true;
    } catch (err: any) {
      if (err?.code === 'P2002') return false;
      if (isMissingTableError(err)) {
        const id = `${scope}\n${key}`;
        if (memoryStore.has(id)) return false;
        memoryStore.set(id, {
          requestHash,
          status: 'PENDING',
          expiresAt: expiresAt.getTime(),
        });
        return true;
      }
      throw new ServiceUnavailableException({
        code: 'IDEMPOTENCY_UNAVAILABLE',
        retryable: true,
        message: 'Order service is temporarily unavailable; please retry',
      });
    }
  }

  private async complete(
    scope: string,
    key: string,
    result: unknown,
  ): Promise<void> {
    // JSON round-trip: store exactly what the client received
    // (Dates -> ISO strings, undefined dropped).
    const responseJson =
      result === undefined ? null : JSON.parse(JSON.stringify(result));
    const delegate = this.delegate();
    if (!delegate) {
      const rec = memoryStore.get(`${scope}\n${key}`);
      if (rec) {
        rec.status = 'COMPLETED';
        rec.responseJson = responseJson;
      }
      return;
    }
    try {
      await delegate.update({
        where: { scope_key: { scope, key } },
        data: { status: 'COMPLETED', responseJson },
      });
    } catch (err) {
      if (isMissingTableError(err)) {
        const rec = memoryStore.get(`${scope}\n${key}`);
        if (rec) {
          rec.status = 'COMPLETED';
          rec.responseJson = responseJson;
        }
        return;
      }
      // The order/payment already succeeded; failing to record the
      // replay response must not turn that success into an error.
      // Release the PENDING claim so a retry is not stuck at 409 —
      // a duplicate is then possible but the client got its result.
      await this.release(scope, key).catch(() => null);
    }
  }

  private async release(scope: string, key: string): Promise<void> {
    memoryStore.delete(`${scope}\n${key}`);
    const delegate = this.delegate();
    if (!delegate) return;
    await delegate
      .delete({ where: { scope_key: { scope, key } } })
      .catch(() => null);
  }
}
