/**
 * Knowing an order or job id is not enough to read or change it. Whoever
 * places an order gets its access key; staff use their own sign-in.
 */
import {
  Injectable, CanActivate, ExecutionContext, UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { jwtSecret, verifyTokenIdentity } from './jwt-auth.guard';
import { timingSafeEqualStr } from './kiosk-auth.guard';
import { adminTokenFrom } from './session';

/** Derived from the server secret, so nothing extra has to be stored. */
export function orderKey(orderId: string): string {
  return crypto.createHmac('sha256', jwtSecret())
    .update(`order-access:v1:${orderId}`)
    .digest('base64url')
    .slice(0, 32);
}

/** Add the key to the answer that created the order. */
export function withOrderKey<T>(result: T, orderId = (result as any)?.orderId): T {
  return orderId ? { ...(result as any), accessKey: orderKey(orderId) } : result;
}

const JOB_MODELS = ['photoJob', 'designJob', 'documentJob', 'templateJob'] as const;

@Injectable()
export class OrderAccessGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const target = await this.target(req);

    const key = req.headers?.['x-order-key'];
    if (target.orderId && typeof key === 'string' &&
        timingSafeEqualStr(key, orderKey(target.orderId))) {
      return true;
    }
    if (await this.isAdmin(req) || await this.isOwningShop(req, target)) return true;

    throw new UnauthorizedException({
      code: 'ORDER_KEY_REQUIRED',
      message: 'যে ফোন বা ব্রাউজার থেকে অর্ডার দিয়েছিলেন সেখান থেকে খুলুন, অথবা টোকেন দিয়ে খুঁজুন।',
    });
  }

  private async target(req: any): Promise<{ orderId?: string; kioskId?: string }> {
    const params = req.params ?? {};
    if (params.jobId) {
      for (const model of JOB_MODELS) {
        const job = await (this.prisma as any)[model]?.findUnique({
          where: { id: String(params.jobId) },
          select: { orderId: true, kioskId: true },
        }).catch(() => null);
        if (job) return { orderId: job.orderId ?? undefined, kioskId: job.kioskId };
      }
      return {};
    }
    const orderId = params.orderId ?? params.id ?? req.body?.orderId;
    return typeof orderId === 'string' && orderId ? { orderId } : {};
  }

  private async isAdmin(req: any): Promise<boolean> {
    const found = adminTokenFrom(req);
    if (!found) return false;
    try {
      const decoded = jwt.verify(found.token, jwtSecret(), { algorithms: ['HS256'] });
      const user = await verifyTokenIdentity(this.prisma, decoded);
      if (!user || !['ADMIN', 'SUPER_ADMIN'].includes(user.role) ||
          !(user.isApproved || user.role === 'SUPER_ADMIN')) return false;
      req.user = user;
      return true;
    } catch {
      return false;
    }
  }

  private async isOwningShop(
    req: any, target: { orderId?: string; kioskId?: string },
  ): Promise<boolean> {
    const secret = req.headers?.['x-kiosk-secret'];
    if (!secret) return false;
    const kioskId = target.kioskId ?? (target.orderId
      ? (await this.prisma.order.findUnique({
          where: { id: target.orderId }, select: { kioskId: true },
        }))?.kioskId
      : undefined);
    if (!kioskId) return false;
    const kiosk = await this.prisma.kiosk.findUnique({ where: { deviceId: kioskId } });
    return !!kiosk?.apiSecret && timingSafeEqualStr(String(secret), kiosk.apiSecret);
  }
}
