export type ServiceName = 'photo' | 'upload' | 'design' | 'document' | 'templates' | 'suit';
export declare const SERVICE_NAMES: ServiceName[];
export declare const SERVICE_COLUMNS: Record<ServiceName, string>;
export declare const SERVICE_DEFAULTS: Record<ServiceName, boolean>;
export declare const DESIGN_PRICE_COLUMNS: Record<string, string>;
export declare const DOCUMENT_PRICE_COLUMNS: Record<string, string>;
export type ConfigRow = Record<string, any> | null | undefined;
export interface ResolvedAppConfig {
    bwPrice: number;
    colorPrice: number;
    photo4RPrice: number;
    visitingCard100: number;
    paperThreshold: number;
    designPrices: Record<string, number>;
    documentPrices: Record<string, number>;
    services: Record<ServiceName, boolean>;
    banner: {
        title: string;
        text: string;
        active: boolean;
    };
}
export declare function resolveAppConfig(row: ConfigRow): ResolvedAppConfig;
export declare function seedConfigData(): Record<string, unknown>;
interface PrismaLike {
    config: {
        findFirst(args?: any): Promise<any>;
    };
    kiosk?: {
        findUnique(args: any): Promise<any>;
    };
}
export declare function loadConfigRow(prisma: PrismaLike): Promise<ConfigRow>;
export declare function loadConfigRowStrict(prisma: PrismaLike): Promise<ConfigRow>;
export declare function loadAppConfig(prisma: PrismaLike, kioskDeviceId?: string | null): Promise<ResolvedAppConfig>;
export declare function loadAppConfigStrict(prisma: PrismaLike, kioskDeviceId?: string | null): Promise<ResolvedAppConfig>;
export declare function assertShopOrderAllowed(prisma: PrismaLike, kioskDeviceId?: string | null, feature?: string): Promise<void>;
export declare function assertServiceEnabled(prisma: PrismaLike, service: ServiceName, kioskDeviceId?: string | null): Promise<ResolvedAppConfig>;
export declare function isSuitRequested(suitType: unknown): boolean;
export {};
