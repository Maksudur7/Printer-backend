import { DocumentType } from '@prisma/client';
export declare class CreateDocumentJobDto {
    kioskId: string;
    phone?: string;
    name?: string;
    docType: DocumentType;
    docData: Record<string, any>;
    pageCount?: number;
    copyCount?: number;
    isColor?: boolean;
    paperSize?: string;
    unitPrice?: number;
    clientRequestId?: string;
}
