import { PrismaService } from '../../shared/prisma/prisma.service';
import { StorageService } from '../../shared/storage/storage.service';
export declare class SuitsService {
    private readonly prisma;
    private readonly storage;
    constructor(prisma: PrismaService, storage: StorageService);
    list(includeInactive?: boolean): import("@prisma/client").Prisma.PrismaPromise<{
        name: string;
        id: string;
        active: boolean;
    }[]>;
    private find;
    image(id: string): Promise<{
        data: Buffer<ArrayBufferLike>;
        neck: string;
    }>;
    create(file: {
        buffer?: Buffer;
    } | undefined, body: {
        name?: unknown;
        neck?: unknown;
    }): Promise<{
        name: string;
        id: string;
        active: boolean;
    }>;
    setActive(id: string, active: boolean): Promise<{
        name: string;
        id: string;
        active: boolean;
    }>;
    remove(id: string): Promise<{
        success: boolean;
    }>;
}
