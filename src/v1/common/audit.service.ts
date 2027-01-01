import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';

/**
 * Admin audit log (gap wave-2): who changed price / lock / payment /
 * template / user, when, from where. Written by AuditInterceptor for
 * every admin mutation and explicitly for auth events (login, logout,
 * password change/reset, session revoke).
 *
 * Best-effort by design: if the AdminAuditLog table has not been
 * migrated yet, admin work must not break — the failure is logged
 * once and swallowed. Details are sanitized: field names and safe
 * primitive values only, never passwords/tokens/secrets/file bodies.
 */

export interface AuditEntry {
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  method?: string | null;
  path?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  statusCode?: number | null;
  ip?: string | null;
  details?: unknown;
}

const SENSITIVE_KEY =
  /password|passwd|secret|token|authorization|pin|api[-_]?key|wifi/i;
const BULK_KEY = /^(body|html|style|designData|docData|values|file|image|data)$/i;

export function sanitizeAuditDetails(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    return value.length > 200 ? `${value.slice(0, 200)}…` : value;
  }
  if (Array.isArray(value)) {
    if (depth >= 2) return `[${value.length} items]`;
    return value.slice(0, 20).map((v) => sanitizeAuditDetails(v, depth + 1));
  }
  if (typeof value === 'object') {
    if (depth >= 2) return '[object]';
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY.test(k)) out[k] = '[redacted]';
      else if (BULK_KEY.test(k)) {
        out[k] =
          typeof v === 'string' ? `[${v.length} chars]` : '[omitted]';
      } else out[k] = sanitizeAuditDetails(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

const ID_LIKE =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Z]{2}-\d{8}-\w+|\d+)$/i;

/** 'PATCH /v1/kiosks/admin/commission/K1' -> 'kiosks.commission.update' */
export function deriveAuditAction(method: string, path: string): string {
  const segments = String(path || '')
    .split('?')[0]
    .split('/')
    .filter(Boolean)
    .filter((s) => s !== 'v1');
  const resource = segments[0] || 'root';
  const words = segments
    .slice(1)
    .filter((s) => !ID_LIKE.test(s) && s.length <= 40)
    .slice(0, 2);
  const verb =
    method === 'POST'
      ? 'create'
      : method === 'DELETE'
        ? 'delete'
        : method === 'PATCH' || method === 'PUT'
          ? 'update'
          : method.toLowerCase();
  // Action words that already read as verbs keep their name:
  // POST /v1/auth/logout -> auth.logout, not auth.logout.create.
  const last = words[words.length - 1];
  if (
    last &&
    /^(logout|login|approve|reject|lock|unlock|cash-confirm|revoke-sessions|reset-link|change-password|forgot-password|reset-password|manual-confirm|duplicate|import|export|erase|restore|reprint|retry|rotate)$/.test(
      last,
    )
  ) {
    return [resource, ...words].join('.');
  }
  return [resource, ...words, verb].join('.');
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);
  private warned = false;

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  async log(entry: AuditEntry): Promise<void> {
    const db: any = this.prisma as any;
    if (!db?.adminAuditLog?.create) return;
    try {
      await db.adminAuditLog.create({
        data: {
          actorId: entry.actorId ?? null,
          actorEmail: entry.actorEmail ?? null,
          actorRole: entry.actorRole ?? null,
          action: String(entry.action).slice(0, 120),
          method: entry.method ?? null,
          path: entry.path ? String(entry.path).slice(0, 500) : null,
          targetType: entry.targetType ?? null,
          targetId: entry.targetId
            ? String(entry.targetId).slice(0, 200)
            : null,
          statusCode: entry.statusCode ?? null,
          ip: entry.ip ? String(entry.ip).slice(0, 64) : null,
          details:
            entry.details === undefined
              ? null
              : (sanitizeAuditDetails(entry.details) as any),
        },
      });
    } catch (err: any) {
      if (!this.warned) {
        this.warned = true;
        this.logger.warn(
          `Admin audit log write failed (migration applied?): ${err?.message}`,
        );
      }
    }
  }

  async list(opts: { limit?: number; offset?: number; action?: string }) {
    const limit = Math.min(200, Math.max(1, Math.floor(Number(opts.limit)) || 50));
    const offset = Math.max(0, Math.floor(Number(opts.offset)) || 0);
    const where: any = {};
    if (opts.action?.trim()) {
      where.action = { contains: opts.action.trim(), mode: 'insensitive' };
    }
    const db: any = this.prisma as any;
    const [total, entries] = await Promise.all([
      db.adminAuditLog.count({ where }),
      db.adminAuditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
    ]);
    return { total, limit, offset, entries };
  }
}
