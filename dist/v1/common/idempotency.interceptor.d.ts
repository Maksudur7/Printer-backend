import { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { PrismaService } from '../shared/prisma/prisma.service';
export declare function clearIdempotencyMemoryStore(): void;
export declare class IdempotencyInterceptor implements NestInterceptor {
    private readonly prisma?;
    constructor(prisma?: PrismaService | undefined);
    private delegate;
    intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>>;
    private lookup;
    private memoryLookup;
    private claim;
    private complete;
    private release;
}
