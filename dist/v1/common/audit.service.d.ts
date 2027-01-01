import { PrismaService } from '../shared/prisma/prisma.service';
export interface AuditEntry {
    actorId?: string | null;
    actorEmail?: string | null;
    actorRole?: string | null;
    action: string;
    method?: string | null;
    path?: string | null;
    targetType?: string | null;
    targetId?: string | null;
    statusCode?: number | null;
    ip?: string | null;
    details?: unknown;
}
export declare function sanitizeAuditDetails(value: unknown, depth?: number): unknown;
export declare function deriveAuditAction(method: string, path: string): string;
export declare class AuditService {
    private readonly prisma?;
    private readonly logger;
    private warned;
    constructor(prisma?: PrismaService | undefined);
    log(entry: AuditEntry): Promise<void>;
    list(opts: {
        limit?: number;
        offset?: number;
        action?: string;
    }): Promise<{
        total: any;
        limit: number;
        offset: number;
        entries: any;
    }>;
}
