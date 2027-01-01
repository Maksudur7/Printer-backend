import { PrismaService } from '../../shared/prisma/prisma.service';
export declare const LEAD_STATUSES: string[];
export declare class ShopLeadsService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    create(body: Record<string, unknown>): Promise<{
        success: boolean;
    }>;
    list(): import("@prisma/client").Prisma.PrismaPromise<{
        status: string;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        phone: string;
        note: string | null;
        ownerName: string;
        shopName: string;
        area: string;
    }[]>;
    setStatus(id: string, status: unknown): Promise<{
        status: string;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        phone: string;
        note: string | null;
        ownerName: string;
        shopName: string;
        area: string;
    }>;
}
export declare class ShopLeadsController {
    private readonly leads;
    constructor(leads: ShopLeadsService);
    create(body: any): Promise<{
        success: boolean;
    }>;
    list(): import("@prisma/client").Prisma.PrismaPromise<{
        status: string;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        phone: string;
        note: string | null;
        ownerName: string;
        shopName: string;
        area: string;
    }[]>;
    setStatus(id: string, body: any): Promise<{
        status: string;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        phone: string;
        note: string | null;
        ownerName: string;
        shopName: string;
        area: string;
    }>;
}
export declare class ShopLeadsModule {
}
