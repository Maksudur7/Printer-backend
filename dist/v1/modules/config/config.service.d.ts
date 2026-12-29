import { ServiceName } from './app-config';
import { PrismaService } from '../../shared/prisma/prisma.service';
export declare const SHOP_LOOKUP_TIMEOUT_MS = 10000;
export declare class ConfigService {
    private prisma;
    constructor(prisma: PrismaService);
    private present;
    get(): Promise<any>;
    pricing(kioskDeviceId?: string): Promise<{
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
        services: Record<ServiceName, boolean>;
        banner: {
            title: string;
            text: string;
            active: boolean;
        };
    }>;
    banner(): Promise<{
        title: string;
        text: string;
        active: boolean;
    }>;
    retention(): {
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
    update(data: any): Promise<any>;
}
