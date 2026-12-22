import { PaperType } from '@prisma/client';
export declare class ReprintPhotoJobDto {
    kioskId: string;
    copyCount?: number;
    paperType?: PaperType;
    printerName?: string;
    clientRequestId?: string;
}
