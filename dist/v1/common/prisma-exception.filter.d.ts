import { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
export declare class PrismaExceptionFilter implements ExceptionFilter {
    private readonly logger;
    catch(exception: unknown, host: ArgumentsHost): any;
}
