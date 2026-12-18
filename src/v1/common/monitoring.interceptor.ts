import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, lastValueFrom, of } from 'rxjs';
import { emitAnalyticsEvent, emitFailureEvent } from './monitoring';

/**
 * Funnel events for order creation + payment init, whether or not
 * the client sent an idempotency key. Registered globally; only
 * POST create/reprint/payment-init routes emit. Idempotent replays
 * (flagged by IdempotencyInterceptor) do not double-count.
 * No-op when ANALYTICS_WEBHOOK_URL / ERROR_WEBHOOK_URL are unset.
 */
const ORDER_ROUTE =
  /^\/v1\/(order\/upload|photo-studio\/(upload|reprint\/[^/]+)|design-studio\/(jobs|reprint\/[^/]+)|document-studio\/(jobs|reprint\/[^/]+)|template-studio\/(jobs|reprint\/[^/]+)|search\/reprint)$/;
const PAYMENT_ROUTE = /^\/v1\/payments\/(initiate|init\/[^/]+|cash-intent)$/;

@Injectable()
export class MonitoringInterceptor implements NestInterceptor {
  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest();
    const path = String(req.url || '').split('?')[0];
    const isOrder = ORDER_ROUTE.test(path);
    const isPayment = PAYMENT_ROUTE.test(path);
    if (String(req.method || '').toUpperCase() !== 'POST' || (!isOrder && !isPayment)) {
      return next.handle();
    }
    try {
      const result: any = await lastValueFrom(next.handle());
      if (!req.idempotencyReplay) {
        if (isOrder) {
          emitAnalyticsEvent('order_created', {
            route: path,
            kioskId: req.body?.kioskId,
            orderId: result?.orderId || result?.id,
            serviceType: result?.serviceType,
            amount: result?.totalAmount,
            status: 'CREATED',
          });
        } else if (result?.success === false) {
          emitFailureEvent('payment_failed', {
            route: path,
            orderId: req.body?.orderId || req.params?.orderId,
            method: req.body?.method,
            status: result?.paymentStatus || 'PENDING',
            code: 'PAYMENT_NOT_AVAILABLE',
          });
        } else {
          emitAnalyticsEvent('payment_initiated', {
            route: path,
            orderId: req.body?.orderId || req.params?.orderId,
            method: req.body?.method,
            status: 'INITIATED',
          });
        }
      }
      return of(result);
    } catch (err: any) {
      emitFailureEvent(isPayment ? 'payment_failed' : 'order_failed', {
        route: path,
        kioskId: req.body?.kioskId,
        orderId: req.body?.orderId || req.params?.orderId,
        method: req.body?.method,
        code: err?.response?.code || err?.code,
        httpStatus: err?.status,
      });
      throw err;
    }
  }
}
