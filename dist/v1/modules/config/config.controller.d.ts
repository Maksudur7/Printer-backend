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
    updateConfig(data: {
        bwPrice?: number;
        colorPrice?: number;
        photo4RPrice?: number;
        visitingCard100?: number;
        paperThreshold?: number;
    }): Promise<any>;
}
export declare class PricingController {
    private readonly configService;
    constructor(configService: ConfigService);
    getPricing(): Promise<{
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
    }>;
}
