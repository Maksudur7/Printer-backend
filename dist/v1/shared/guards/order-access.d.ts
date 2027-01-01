import { CanActivate, ExecutionContext } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
export declare function orderKey(orderId: string): string;
export declare function withOrderKey<T>(result: T, orderId?: any): T;
export declare class OrderAccessGuard implements CanActivate {
    private readonly prisma;
    constructor(prisma: PrismaService);
    canActivate(context: ExecutionContext): Promise<boolean>;
    private target;
    private isAdmin;
    private isOwningShop;
}
