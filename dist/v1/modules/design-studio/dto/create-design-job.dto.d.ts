import { DesignService } from '@prisma/client';
export declare class CreateDesignJobDto {
    kioskId: string;
    phone?: string;
    name?: string;
    templateId: string;
    templateName: string;
    serviceType: DesignService;
    designData: Record<string, any>;
    paperSize?: string;
    isDoubleSide?: boolean;
    copyCount?: number;
    unitPrice?: number;
    clientRequestId?: string;
}
