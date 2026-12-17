export interface PricingConfigLike {
    bwPrice?: number | null;
    colorPrice?: number | null;
    photo4RPrice?: number | null;
    updatedAt?: Date | string | null;
}
export declare function buildPricingTable(config: PricingConfigLike | null | undefined): {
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
};
export type PricingTable = ReturnType<typeof buildPricingTable>;
