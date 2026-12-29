export declare class CreateTemplateJobDto {
    kioskId: string;
    slug: string;
    values: Record<string, any>;
    phone?: string;
    name?: string;
    copyCount?: number;
    isColor?: boolean;
    clientRequestId?: string;
}
export declare class ReprintTemplateJobDto {
    kioskId?: string;
    copyCount?: number;
    clientRequestId?: string;
}
