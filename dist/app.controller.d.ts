import { AppService } from './app.service';
import { PrismaService } from './v1/shared/prisma/prisma.service';
import type { Response } from 'express';
export declare class AppController {
    private readonly appService;
    private readonly prismaService;
    constructor(appService: AppService, prismaService: PrismaService);
    getHello(): string;
    healthCheck(res: Response): Promise<{
        status: string;
        timestamp: string;
        database: string;
    }>;
    getQrCode(text: string, res: Response): Promise<Response<any, Record<string, any>>>;
}
