import type { Response } from 'express';
import { StorageService } from './storage.service';
import { PrismaService } from '../prisma/prisma.service';
export declare class FilesController {
    private readonly storage;
    private readonly prisma?;
    constructor(storage: StorageService, prisma?: PrismaService | undefined);
    download(key: string, exp: string, sig: string, scope: string, deviceId: string, res: Response): Promise<void>;
}
