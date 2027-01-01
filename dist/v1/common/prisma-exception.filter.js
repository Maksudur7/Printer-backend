"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var PrismaExceptionFilter_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrismaExceptionFilter = void 0;
const common_1 = require("@nestjs/common");
const monitoring_1 = require("./monitoring");
let PrismaExceptionFilter = PrismaExceptionFilter_1 = class PrismaExceptionFilter {
    logger = new common_1.Logger(PrismaExceptionFilter_1.name);
    catch(exception, host) {
        const ctx = host.switchToHttp();
        const res = ctx.getResponse();
        const req = ctx.getRequest();
        if (exception instanceof common_1.HttpException) {
            const status = exception.getStatus();
            if (status >= 500) {
                (0, monitoring_1.emitErrorEvent)('server_error', {
                    route: String(req?.url || '').split('?')[0],
                    httpStatus: status,
                    code: exception.getResponse()?.code,
                });
            }
            const body = exception.getResponse();
            return res
                .status(status)
                .json(typeof body === 'string'
                ? { statusCode: status, message: body }
                : body);
        }
        const code = exception?.code;
        const known = {
            P2025: [404, 'NOT_FOUND', 'Record not found'],
            P2002: [409, 'CONFLICT', 'Record already exists'],
            P2003: [409, 'CONFLICT', 'Related record constraint failed'],
            P2021: [503, 'DB_UNAVAILABLE', 'Database is not ready'],
            P1001: [503, 'DB_UNAVAILABLE', 'Database unreachable'],
            P1002: [503, 'DB_UNAVAILABLE', 'Database connection timed out'],
        };
        if (code && known[code]) {
            const [status, errCode, message] = known[code];
            this.logger.warn(`${req?.method} ${req?.url} -> ${status} ${code}: ${exception?.message}`);
            return res.status(status).json({ statusCode: status, code: errCode, message });
        }
        const httpStatus = Number(exception?.statusCode);
        if (httpStatus >= 400 && httpStatus < 500) {
            return res.status(httpStatus).json({
                statusCode: httpStatus,
                code: httpStatus === 413 ? 'BODY_TOO_LARGE' : 'BAD_REQUEST',
                message: httpStatus === 413 ? 'Request is too large' : 'Bad request',
            });
        }
        if (code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({
                statusCode: 413,
                code: 'FILE_TOO_LARGE',
                message: 'Uploaded file is too large',
            });
        }
        this.logger.error(`${req?.method} ${req?.url} -> 500: ${exception?.stack || String(exception)}`);
        (0, monitoring_1.emitErrorEvent)('server_error', {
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
};
exports.PrismaExceptionFilter = PrismaExceptionFilter;
exports.PrismaExceptionFilter = PrismaExceptionFilter = PrismaExceptionFilter_1 = __decorate([
    (0, common_1.Catch)()
], PrismaExceptionFilter);
//# sourceMappingURL=prisma-exception.filter.js.map