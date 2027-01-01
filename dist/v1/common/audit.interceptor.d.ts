import { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { AuditService } from './audit.service';
export declare class AuditInterceptor implements NestInterceptor {
    private readonly audit?;
    constructor(audit?: AuditService | undefined);
    intercept(context: ExecutionContext, next: CallHandler): Observable<any>;
}
