import { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
export declare const ALLOW_UNAPPROVED_KEY = "allowUnapproved";
export declare const AllowUnapproved: () => import("@nestjs/common").CustomDecorator<string>;
export declare class JwtAuthGuard implements CanActivate {
    private readonly reflector?;
    constructor(reflector?: Reflector | undefined);
    canActivate(context: ExecutionContext): boolean;
}
