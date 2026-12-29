import { ConfigService } from './config.service';
export declare class ConfigController {
    private readonly configService;
    constructor(configService: ConfigService);
    getConfig(): Promise<any>;
    getRetention(): {
        unit: string;
        stagingDays: number;
        originalsDays: number;
        processedDays: number;
        sheetsDays: number;
        thumbnailsDays: number;
        designsDays: number;
        documentsDays: number;
        backupsDays: number;
    };
    getBanner(): Promise<{
        title: string;
        text: string;
        active: boolean;
    }>;
    updateConfig(data: Record<string, unknown>): Promise<any>;
    patchConfig(data: Record<string, unknown>): Promise<any>;
}
export declare class PricingController {
    private readonly configService;
    constructor(configService: ConfigService);
    getPricing(kiosk?: string): Promise<{
        paymentMethods: ("CASH" | "BKASH" | "NAGAD" | "CARD")[];
        availablePaymentMethods: ("CASH" | "BKASH" | "NAGAD" | "CARD")[];
        priceOverrides: import("./shop-config").ShopPriceOverrides | null;
        locks: import("./shop-config").ShopLocks | null;
        shopLocked: boolean;
        lockedFeatures: ("design" | "document" | "photo" | "upload" | "templates" | "suit" | "reprint")[];
        priceLocked: boolean;
        paymentLocked: boolean;
        printerRoles: Record<string, string>;
        kiosk: {
            deviceId: string;
            name: string | null;
        } | null;
        shop: {
            deviceId: string;
            name: string | null;
            locked: boolean;
            lockedFeatures: ("design" | "document" | "photo" | "upload" | "templates" | "suit" | "reprint")[];
            featureLocks: Record<string, boolean>;
            online: boolean;
            priceLocked: boolean;
            paymentLocked: boolean;
            paymentMethods: ("CASH" | "BKASH" | "NAGAD" | "CARD")[];
            printerRoles: Record<string, string>;
            printOptions: import("./print-options").PrintOptions;
        } | null;
        currency: string;
        updatedAt: string | Date | null;
        print: {
            bwPerPage: number;
            colorPerPage: number;
        };
        photo: {
            base4RPrice: number;
            presets: Record<string, {
                preset: string;
                unitPrice: number;
                multiplier: number;
                sheetSize: string;
                photoType: string;
            }>;
        };
        design: Record<string, {
            serviceType: string;
            unitPrice: number;
            doubleSideUnitPrice: number;
            paperSize: string;
            minQuantity: number;
            minTotal: number;
        }>;
        document: Record<string, {
            docType: string;
            unitPricePerPage: number;
            colorUnitPricePerPage: number;
        }>;
        basePrices: {
            bwPrice: number;
            colorPrice: number;
            photo4RPrice: number;
            visitingCard100: number;
            design: Record<string, number>;
            document: Record<string, number>;
        };
        services: Record<import("./app-config").ServiceName, boolean>;
        banner: {
            title: string;
            text: string;
            active: boolean;
        };
    }>;
}
