import { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
export declare const ALLOW_UNAPPROVED_KEY = "allowUnapproved";
export declare const AllowUnapproved: () => import("@nestjs/common").CustomDecorator<string>;
export declare function jwtSecret(): string;
export declare function verifyTokenIdentity(prisma: any, decoded: any): Promise<any | null>;
export declare class JwtAuthGuard implements CanActivate {
    private readonly reflector?;
    private readonly prisma?;
    constructor(reflector?: Reflector | undefined, prisma?: PrismaService | undefined);
    canActivate(context: ExecutionContext): Promise<boolean>;
}
export declare class OptionalAdminGuard implements CanActivate {
    private readonly prisma?;
    constructor(prisma?: PrismaService | undefined);
    canActivate(context: ExecutionContext): Promise<boolean>;
}
