import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Optional,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { AuditService, deriveAuditAction } from './audit.service';

const MUTATING = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);
const ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'OPERATOR']);
// Auth events are logged explicitly by AuthService with richer
// detail; the interceptor must not double-log them.
const EXPLICIT_AUTH_PATHS = [
  '/v1/auth/login',
  '/v1/auth/logout',
  '/v1/auth/change-password',
  '/v1/auth/forgot-password',
  '/v1/auth/reset-password',
];

/**
 * Records every admin mutation (price, lock, payment, template,
 * user, backup...) in AdminAuditLog, success or failure. Read-only
 * admin GETs and customer/kiosk traffic are not logged here.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(@Optional() private readonly audit?: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const method = String(req?.method || '').toUpperCase();
    const path = String(req?.originalUrl || req?.url || '').split('?')[0];
    const user = req?.user;
    const shouldLog =
      this.audit &&
      MUTATING.has(method) &&
      user &&
      ADMIN_ROLES.has(user.role) &&
      !EXPLICIT_AUTH_PATHS.some((p) => path.endsWith(p));
    if (!shouldLog) return next.handle();

    const write = (statusCode: number) => {
      const segments = path.split('/').filter(Boolean);
      void this.audit!.log({
        actorId: user.sub ?? user.id ?? null,
        actorEmail: user.email ?? null,
        actorRole: user.role ?? null,
        action: deriveAuditAction(method, path),
        method,
        path,
        targetType: segments[1] ?? null, // after /v1
        targetId:
          req?.params?.id ?? req?.params?.deviceId ?? req?.body?.orderId ?? null,
        statusCode,
        ip: req?.ip ?? req?.headers?.['x-forwarded-for'] ?? null,
        details: req?.body,
      });
    };
    return next.handle().pipe(
      tap({
        next: () => write(context.switchToHttp().getResponse()?.statusCode ?? 200),
        error: (err: any) => write(err?.status ?? err?.statusCode ?? 500),
      }),
    );
  }
}
