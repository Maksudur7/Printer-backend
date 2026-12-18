import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  SetMetadata,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';

/** Routes an authenticated-but-unapproved user may still reach
 *  (e.g. GET /v1/auth/me, which the pending-approval page polls). */
export const ALLOW_UNAPPROVED_KEY = 'allowUnapproved';
export const AllowUnapproved = () => SetMetadata(ALLOW_UNAPPROVED_KEY, true);

// Read lazily: import-time capture ran before main.ts could set the
// local-dev default (dead code) and would ignore secret rotation.
// Fail closed in production; dev-only fallback otherwise.
export function jwtSecret(): string {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: JWT_SECRET environment variable is required.');
  }
  return 'dev-only-insecure-jwt-secret-change-me';
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(@Optional() private readonly reflector?: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }

    const token = authHeader.split(' ')[1];

    try {
      const decoded = jwt.verify(token, jwtSecret(), {
        algorithms: ['HS256'], // Prevent algorithm confusion attacks
      }) as any;

      // Block unapproved users from protected routes, except routes
      // explicitly marked @AllowUnapproved() (own-profile check only).
      const allowUnapproved = this.reflector?.getAllAndOverride<boolean>(
        ALLOW_UNAPPROVED_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (!allowUnapproved && !decoded.isApproved && decoded.role !== 'SUPER_ADMIN') {
        throw new UnauthorizedException('Account pending administrator approval');
      }

      request.user = decoded;
      return true;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}

/**
 * Optional admin identity for endpoints that are public by default but
 * widen for admins (e.g. template list ?includeInactive=true). Never
 * throws: a missing/invalid/non-admin token simply leaves req.user
 * unset, and the handler decides whether the widened view is allowed.
 */
@Injectable()
export class OptionalAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers?.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      try {
        const decoded = jwt.verify(authHeader.split(' ')[1], jwtSecret(), {
          algorithms: ['HS256'],
        }) as any;
        if (
          ['ADMIN', 'SUPER_ADMIN'].includes(decoded.role) &&
          (decoded.isApproved || decoded.role === 'SUPER_ADMIN')
        ) {
          request.user = decoded;
        }
      } catch {
        // Anonymous/invalid token: public view only.
      }
    }
    return true;
  }
}
