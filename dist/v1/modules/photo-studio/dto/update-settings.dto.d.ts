import { PaperType } from '@prisma/client';
export declare class UpdateSettingsDto {
    bgColor?: string;
    layoutPreset?: string;
    govtPreset?: string;
    suitType?: string;
    photoCategory?: string;
    customWidthMm?: number;
    customHeightMm?: number;
    sheetSize?: string;
    autoCorrect?: boolean;
    brightness?: number;
    contrast?: number;
    saturation?: number;
    sharpness?: number;
    smoothing?: number;
    copyCount?: number;
    paperType?: PaperType;
    printerName?: string;
    triggerProcess?: boolean;
    preset?: string;
    photoType?: string;
    backdropStyle?: string;
    paper?: string;
}
