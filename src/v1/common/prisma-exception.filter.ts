import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { emitErrorEvent } from './monitoring';

/**
 * Maps Prisma/DB errors to honest HTTP states instead of leaking raw
 * Prisma messages as 500s (P2025 record-not-found was a 500 on many
 * update/delete paths; P2002 unique races likewise). HttpExceptions
 * pass through untouched so existing error shapes don't change.
 * Unknown errors become a generic 500 — internals are logged, never
 * returned to the client.
 */
@Catch()
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();
    const req = ctx.getRequest();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status >= 500) {
        emitErrorEvent('server_error', {
          route: String(req?.url || '').split('?')[0],
          httpStatus: status,
          code: (exception.getResponse() as any)?.code,
        });
      }
      const body = exception.getResponse();
      return res
        .status(status)
        .json(
          typeof body === 'string'
            ? { statusCode: status, message: body }
            : body,
        );
    }

    const code = (exception as any)?.code;
    const known: Record<string, [number, string, string]> = {
      P2025: [404, 'NOT_FOUND', 'Record not found'],
      P2002: [409, 'CONFLICT', 'Record already exists'],
      P2003: [409, 'CONFLICT', 'Related record constraint failed'],
      P2021: [503, 'DB_UNAVAILABLE', 'Database is not ready'],
      P1001: [503, 'DB_UNAVAILABLE', 'Database unreachable'],
      P1002: [503, 'DB_UNAVAILABLE', 'Database connection timed out'],
    };
    if (code && known[code]) {
      const [status, errCode, message] = known[code];
      this.logger.warn(
        `${req?.method} ${req?.url} -> ${status} ${code}: ${(exception as Error)?.message}`,
      );
      return res.status(status).json({ statusCode: status, code: errCode, message });
    }

    // The body parser reports a bad or oversized request as a plain Error
    // that carries its own 4xx status.
    const httpStatus = Number((exception as any)?.statusCode);
    if (httpStatus >= 400 && httpStatus < 500) {
      return res.status(httpStatus).json({
        statusCode: httpStatus,
        code: httpStatus === 413 ? 'BODY_TOO_LARGE' : 'BAD_REQUEST',
        message: httpStatus === 413 ? 'Request is too large' : 'Bad request',
      });
    }

    // Multer file-size errors arrive as plain Errors with this code.
    if (code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        statusCode: 413,
        code: 'FILE_TOO_LARGE',
        message: 'Uploaded file is too large',
      });
    }

    this.logger.error(
      `${req?.method} ${req?.url} -> 500: ${(exception as Error)?.stack || String(exception)}`,
    );
    emitErrorEvent('server_error', {
      route: String(req?.url || '').split('?')[0],
      httpStatus: 500,
      code: 'INTERNAL_ERROR',
    });
    return res.status(500).json({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
  }
}
