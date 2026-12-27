import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { verifyTokenIdentity } from './jwt-auth.guard';
import { adminTokenFrom } from './session';

/** Constant-time string comparison (length-safe). */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a || '');
  const bb = Buffer.from(b || '');
  if (ba.length !== bb.length) {
    // Still do a comparison to avoid trivial length timing leaks.
    crypto.timingSafeEqual(ba, ba);
    return false;
  }
  return crypto.timingSafeEqual(ba, bb);
}

function extractSecret(req: any): string {
  const header = req.headers?.['x-kiosk-secret'];
  if (header) return String(header);
  const auth = req.headers?.authorization;
  if (auth?.startsWith('Bearer ')) return auth.slice(7);
  return '';
}

export async function resolveDeviceId(prisma: PrismaService, req: any): Promise<string> {
  // Route-param device is the target. Otherwise the OWNING kiosk of the
  // job/order in the request wins over any client-supplied kioskId:
  // previously body {kioskId: <own>, orderId: <other shop's>} authenticated
  // as the caller's shop and then acted on the other shop's order
  // (cash-confirm / render / process cross-shop hole).
  const paramDevice = req.params?.deviceId || req.params?.kioskId;
  if (paramDevice) return String(paramDevice);
  const jobId = req.params?.jobId;
  if (jobId) {
    for (const model of ['photoJob', 'designJob', 'documentJob', 'templateJob'] as const) {
      const job = await (prisma as any)[model]?.findUnique({
        where: { id: String(jobId) }, select: { kioskId: true },
      }).catch(() => null);
      if (job) return job.kioskId;
    }
  }
  const orderId = req.body?.orderId || req.params?.orderId;
  if (orderId) {
    const order = await prisma.order.findUnique({
      where: { id: String(orderId) },
      select: { kioskId: true },
    });
    if (order) return order.kioskId;
  }
  const supplied =
    req.body?.kioskId ||
    req.body?.deviceId ||
    req.query?.kioskId ||
    req.query?.deviceId ||
    req.headers?.['x-device-id'];
  return supplied ? String(supplied) : '';
}

/**
 * Authenticates a physical kiosk/agent by its per-device apiSecret.
 * Header: `x-kiosk-secret: <secret>` (or Bearer). Kiosks without a
 * provisioned secret are rejected — rotate via POST /v1/kiosk/admin/rotate-secret/:deviceId.
 */
@Injectable()
export class KioskAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const deviceId = await resolveDeviceId(this.prisma, req);
    if (!deviceId) {
      throw new UnauthorizedException('Kiosk deviceId is required');
    }
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId } });
    if (!kiosk) throw new UnauthorizedException('Unknown kiosk');
    if (!kiosk.apiSecret) {
      throw new UnauthorizedException(
        'Kiosk secret not provisioned; admin must rotate/provision it first',
      );
    }
    const secret = extractSecret(req);
    if (!secret || !timingSafeEqualStr(secret, kiosk.apiSecret)) {
      throw new UnauthorizedException('Invalid kiosk secret');
    }
    req.kiosk = { deviceId: kiosk.deviceId, id: kiosk.id };
    return true;
  }
}

/** Allows an authenticated admin JWT OR a valid kiosk secret (operator actions). */
@Injectable()
export class KioskOrAdminGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const jwtSecret = process.env.JWT_SECRET;
    const found = req.headers?.['x-kiosk-secret'] ? null : adminTokenFrom(req);
    if (found && jwtSecret) {
      try {
        const decoded = jwt.verify(found.token, jwtSecret, {
          algorithms: ['HS256'],
        }) as any;
        // Same revocation check as the other admin routes: a logged-out
        // or demoted admin's token must not keep working here.
        const user = await verifyTokenIdentity(this.prisma, decoded);
        if (
          user &&
          ['ADMIN', 'SUPER_ADMIN'].includes(user.role) &&
          (user.isApproved || user.role === 'SUPER_ADMIN')
        ) {
          req.user = user;
          return true;
        }
      } catch {
        // fall through to kiosk-secret check
      }
    }
    return new KioskAuthGuard(this.prisma).canActivate(context);
  }
}

/** For public routes that show signed-in staff more: never refuses. */
@Injectable()
export class OptionalShopGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await new KioskOrAdminGuard(this.prisma).canActivate(context).catch(() => false);
    return true;
  }
}

/** Kiosk registration: admin JWT or shared KIOSK_REGISTRATION_SECRET header. */
@Injectable()
export class KioskRegistrationGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const regSecret = (process.env.KIOSK_REGISTRATION_SECRET || '').trim();
    const provided = String(req.headers?.['x-registration-secret'] || '');
    if (regSecret && provided && timingSafeEqualStr(provided, regSecret)) {
      return true;
    }
    // Otherwise require admin JWT.
    return new KioskOrAdminGuard(this.prisma).canActivate(context).catch(() => {
      throw new UnauthorizedException(
        'Kiosk registration requires admin auth or x-registration-secret',
      );
    });
  }
}
