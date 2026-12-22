import { ShopPriceOverrides } from './shop-config';
export interface PricingConfigLike {
    bwPrice?: number | {
        toNumber(): number;
    } | null;
    colorPrice?: number | {
        toNumber(): number;
    } | null;
    photo4RPrice?: number | {
        toNumber(): number;
    } | null;
    updatedAt?: Date | string | null;
    [key: string]: unknown;
}
export declare function buildPricingTable(config: PricingConfigLike | null | undefined, shopOverrides?: ShopPriceOverrides | null): {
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
};
export type PricingTable = ReturnType<typeof buildPricingTable>;
