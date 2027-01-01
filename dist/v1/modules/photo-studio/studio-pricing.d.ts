export declare const STUDIO_PRICE_MULTIPLIERS: Record<string, number>;
export declare function studioUnitPrice(base4R: number, preset?: string | null, sheetSize?: string | null): number;
export declare function clampCopies(n: any): number;
export declare function storageFileUrl(relPath?: string | null): string | null;
export declare const PHOTO_PRESETS: readonly ["passport", "nid", "bd_passport_45x55", "stamp", "job", "us_visa", "4r", "family_4r", "frame_8x10"];
export declare const PHOTO_TYPES: readonly ["single", "family"];
export declare const BACKDROP_STYLES: readonly ["flat", "studio_flash", "gradient_blue", "gradient_grey", "gradient_warm", "vignette"];
export declare const PHOTO_PAPERS: readonly ["auto", "4R", "5R", "6R", "8R", "A4", "LETTER", "8x10"];
export interface PhotoOrderSettings {
    preset: string | null;
    photoType: string;
    backdropStyle: string;
    paper: string;
    sheetSize: string;
    photoCategory: string;
    layoutPreset: string;
    govtPreset: string | null;
}
export declare function resolvePhotoOrderSettings(dto: {
    preset?: string | null;
    photoType?: string | null;
    backdropStyle?: string | null;
    paper?: string | null;
    govtPreset?: string | null;
    layoutPreset?: string | null;
    photoCategory?: string | null;
    sheetSize?: string | null;
}): PhotoOrderSettings;
