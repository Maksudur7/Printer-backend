import { LayoutPlan } from './layoutEngine';
export interface SheetGenerationOptions {
    processedPhotoBuffer: Buffer;
    layout: LayoutPlan;
    drawBorder?: boolean;
    borderHex?: string;
    borderWidthPx?: number;
    cornerMarks?: boolean;
}
export interface SheetOutput {
    sheetJpgBuffer: Buffer;
    pdfBuffer: Buffer;
    widthPx: number;
    heightPx: number;
    dpi: number;
}
export declare function generatePrintSheet(options: SheetGenerationOptions): Promise<SheetOutput>;
export declare function saveSheetAndPdf(output: SheetOutput, targetDir: string, baseName: string): Promise<{
    sheetPath: string;
    pdfPath: string;
}>;
