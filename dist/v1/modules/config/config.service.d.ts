import { PrismaService } from '../../shared/prisma/prisma.service';
export declare class ConfigService {
    private prisma;
    constructor(prisma: PrismaService);
    get(): Promise<any>;
    pricing(): Promise<{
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
