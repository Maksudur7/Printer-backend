import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { decimalsToNumbers } from './money';

/**
 * Money columns are Prisma Decimal(12,2). Without this, JSON would
 * carry them as strings ("40.00") and every frontend price display /
 * arithmetic would break. Convert Decimal instances to plain 2dp
 * numbers on the way out — the API shape stays exactly as before.
 */
@Injectable()
export class MoneyInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(map((data) => decimalsToNumbers(data)));
  }
}
