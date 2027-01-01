import type { Response } from 'express';
import { SuitsService } from './suits.service';
export declare class SuitsController {
    private readonly suits;
    constructor(suits: SuitsService);
    list(): import("@prisma/client").Prisma.PrismaPromise<{
        name: string;
        id: string;
        active: boolean;
    }[]>;
    listAll(): import("@prisma/client").Prisma.PrismaPromise<{
        name: string;
        id: string;
        active: boolean;
    }[]>;
    image(id: string, res: Response): Promise<void>;
    create(file: Express.Multer.File, body: Record<string, unknown>): Promise<{
        name: string;
        id: string;
        active: boolean;
    }>;
    update(id: string, active: unknown): Promise<{
        name: string;
        id: string;
        active: boolean;
    }>;
    remove(id: string): Promise<{
        success: boolean;
    }>;
}
