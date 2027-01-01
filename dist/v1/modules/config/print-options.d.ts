export interface PaperOption {
    id: string;
    color: boolean;
    duplex: boolean;
    colorDuplex: boolean;
}
export type PrintOptions = {
    papers: PaperOption[];
} | null;
export declare const UPLOAD_PAPERS: string[];
interface PrinterRow {
    supportsColor?: boolean | null;
    paperSizes?: unknown;
    capabilities?: unknown;
    role?: string | null;
}
export declare function printOptionsFrom(printers: PrinterRow[] | null | undefined): PrintOptions;
export declare function printRefusal(options: PrintOptions, paper: string, isColor: boolean, isDuplex: boolean): string | null;
export declare function loadPrintOptions(prisma: any, kioskRowId: string | null | undefined): Promise<PrintOptions>;
export {};
