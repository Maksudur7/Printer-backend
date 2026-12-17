import type { Response } from 'express';
import { StorageService } from './storage.service';
export declare class FilesController {
    private readonly storage;
    constructor(storage: StorageService);
    download(key: string, exp: string, sig: string, res: Response): Promise<void>;
}
