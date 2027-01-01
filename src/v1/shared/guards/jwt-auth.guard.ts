import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ServiceUnavailableException,
  SetMetadata,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { adminTokenFrom, writeSessionCookie } from './session';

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

/**
 * Revocation check (gap wave-2): a JWT alone is not enough. The user
 * row must still exist, the token's tv claim must equal the current
 * User.tokenVersion (logout / password change / role change / demote
 * bumps it, killing every older token immediately), and role +
 * approval are read fresh from the DB — a demoted or un-approved
 * admin loses access on the next request, not after 7 days.
 * Returns the fresh identity, or null when revoked/unknown.
 */
export async function verifyTokenIdentity(
  prisma: any,
  decoded: any,
): Promise<any | null> {
  if (!prisma?.user?.findUnique) return decoded; // unit tests w/o DB
  const user = await prisma.user.findUnique({
    where: { id: decoded.sub },
    select: {
      id: true,
      email: true,
      role: true,
      isApproved: true,
      tokenVersion: true,
    },
  });
  if (!user) return null; // deleted admin: token is dead
  if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) return null;
  return {
    ...decoded,
    sub: user.id,
    email: user.email,
    role: user.role,
    isApproved: user.isApproved,
    tv: user.tokenVersion ?? 0,
  };
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Optional() private readonly reflector?: Reflector,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const found = adminTokenFrom(request);
    if (!found) {
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }
    // A cookie that no longer works is removed, or the browser keeps
    // sending it and page scripts cannot clear it.
    const dropCookie = () => {
      if (found.fromCookie) {
        writeSessionCookie(request, context.switchToHttp().getResponse(), '');
      }
    };

    let decoded: any;
    try {
      decoded = jwt.verify(found.token, jwtSecret(), {
        algorithms: ['HS256'], // Prevent algorithm confusion attacks
      }) as any;
    } catch {
      dropCookie();
      throw new UnauthorizedException('Invalid or expired token');
    }

    let identity: any;
    try {
      identity = await verifyTokenIdentity(this.prisma, decoded);
    } catch {
      // Fail closed: if revocation cannot be checked, admin access
      // waits for the DB instead of trusting a possibly-revoked token.
      throw new ServiceUnavailableException(
        'Session check unavailable; please retry',
      );
    }
    if (!identity) {
      dropCookie();
      throw new UnauthorizedException(
        'Session revoked; please log in again',
      );
    }

    // Block unapproved users from protected routes, except routes
    // explicitly marked @AllowUnapproved() (own-profile check only).
    const allowUnapproved = this.reflector?.getAllAndOverride<boolean>(
      ALLOW_UNAPPROVED_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!allowUnapproved && !identity.isApproved && identity.role !== 'SUPER_ADMIN') {
      throw new UnauthorizedException('Account pending administrator approval');
    }

    request.user = identity;
    return true;
  }
}

/**
 * Optional admin identity for endpoints that are public by default but
 * widen for admins (e.g. template list ?includeInactive=true). Never
 * throws: a missing/invalid/revoked/non-admin token simply leaves
 * req.user unset, and the handler decides whether the widened view
 * is allowed.
 */
@Injectable()
export class OptionalAdminGuard implements CanActivate {
  constructor(@Optional() private readonly prisma?: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    try {
      const found = adminTokenFrom(request);
      if (found) {
        const decoded = jwt.verify(found.token, jwtSecret(), {
          algorithms: ['HS256'],
        }) as any;
        const identity = await verifyTokenIdentity(this.prisma, decoded);
        if (
          identity &&
          ['ADMIN', 'SUPER_ADMIN'].includes(identity.role) &&
          (identity.isApproved || identity.role === 'SUPER_ADMIN')
        ) {
          request.user = identity;
        }
      }
    } catch {
      // Anonymous/invalid/revoked token: public view only.
    }
    return true;
  }
}
