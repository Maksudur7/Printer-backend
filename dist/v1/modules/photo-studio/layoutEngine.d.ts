export declare const DPI = 300;
export declare const MM_TO_INCH: number;
export declare const MM_TO_PX: number;
export type UnitType = 'in' | 'mm' | 'px';
export interface PhotoCategoryPreset {
    id: string;
    name: string;
    nameBn?: string;
    widthIn?: number;
    heightIn?: number;
    widthMm?: number;
    heightMm?: number;
    widthPx: number;
    heightPx: number;
    description: string;
    defaultBgColor?: string;
}
export interface PaperSizePreset {
    id: string;
    name: string;
    widthIn: number;
    heightIn: number;
    widthMm?: number;
    heightMm?: number;
    widthPx: number;
    heightPx: number;
    description: string;
}
export declare const PHOTO_PRESETS: Record<string, PhotoCategoryPreset>;
export declare const PAPER_PRESETS: Record<string, PaperSizePreset>;
export declare function convertTo300DpiPx(value: number, unit: UnitType): number;
export interface PhotoSlot {
    index: number;
    x: number;
    y: number;
    width: number;
    height: number;
    col: number;
    row: number;
}
export interface LayoutOptions {
    paperWidthPx: number;
    paperHeightPx: number;
    photoWidthPx: number;
    photoHeightPx: number;
    gapPx?: number;
    outerMarginPx?: number;
    requestedCopies?: number;
    autoRotatePaper?: boolean;
}
export interface LayoutPlan {
    paperWidthPx: number;
    paperHeightPx: number;
    photoWidthPx: number;
    photoHeightPx: number;
    cols: number;
    rows: number;
    maxCapacity: number;
    actualCount: number;
    gapPx: number;
    marginLeft: number;
    marginTop: number;
    slots: PhotoSlot[];
    isPaperLandscape: boolean;
    statusBadge: string;
}
export declare function computeSheetLayout(options: LayoutOptions): LayoutPlan;
