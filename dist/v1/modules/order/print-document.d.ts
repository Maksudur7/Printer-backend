import { UploadFileLike } from '../../common/utils/image-upload.util';
export declare const MAX_ORDER_FILES = 10;
export declare const MAX_ORDER_BYTES: number;
export declare function parsePageSelection(input: unknown, pageCount: number): number[] | null;
export declare function preparePrintFile(file: UploadFileLike, extraFiles: UploadFileLike[], pages?: unknown): Promise<void>;
