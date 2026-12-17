import { UnsupportedMediaTypeException } from '@nestjs/common';
export declare const HEIC_MIMETYPES: readonly ["image/heic", "image/heif"];
export declare const HEIC_EXTENSIONS: readonly [".heic", ".heif"];
export interface UploadFileLike {
    mimetype?: string;
    originalname?: string;
    path?: string;
    buffer?: Buffer;
    filename?: string;
    size?: number;
}
export declare function fileExtension(name?: string): string;
export declare function isHeicMime(mimetype?: string): boolean;
export declare function isHeicExtension(name?: string): boolean;
export declare function isHeicUpload(file: UploadFileLike): boolean;
export declare function isAcceptedPhotoUpload(file: UploadFileLike): boolean;
export declare function isAcceptedPrintUpload(file: UploadFileLike): boolean;
export declare function hasHeifMagic(buffer?: Buffer | null): boolean;
export type SniffedImageFormat = 'jpeg' | 'png' | 'webp' | 'bmp' | 'gif' | 'tiff' | 'heif' | null;
export declare function sniffImageFormat(buffer?: Buffer | null): SniffedImageFormat;
export declare function heicConversionUnavailable(): UnsupportedMediaTypeException;
type SharpFactory = (input: Buffer, options?: Record<string, unknown>) => {
    rotate: () => {
        jpeg: (opts: Record<string, unknown>) => {
            toBuffer: () => Promise<Buffer>;
        };
    };
};
export declare function convertHeicBufferToJpeg(buffer: Buffer, sharpImpl?: SharpFactory): Promise<Buffer>;
export interface NormalizedImage {
    buffer: Buffer;
    mimetype: string;
    filename: string;
    convertedFromHeic: boolean;
}
export declare function normalizeImageBuffer(file: UploadFileLike, buffer: Buffer): Promise<NormalizedImage>;
export declare function convertHeicFileInPlace(file: UploadFileLike): Promise<boolean>;
export {};
