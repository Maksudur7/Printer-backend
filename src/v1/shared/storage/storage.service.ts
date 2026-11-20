import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly uploadsDir = path.resolve(process.cwd(), 'uploads');

  constructor() {
    if (!fs.existsSync(this.uploadsDir)) {
      fs.mkdirSync(this.uploadsDir, { recursive: true });
    }
  }

  /**
   * Save a file buffer to storage.
   * If S3 / Cloudflare R2 is configured in env, can stream to bucket.
   * Defaults to local uploads disk storage.
   */
  async saveFile(relativeKey: string, buffer: Buffer): Promise<string> {
    const fullPath = path.resolve(this.uploadsDir, relativeKey);
    const parentDir = path.dirname(fullPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    fs.writeFileSync(fullPath, buffer);
    this.logger.log(`Saved file to storage: ${relativeKey}`);
    return relativeKey;
  }

  /**
   * Check if file exists in storage.
   */
  fileExists(relativeKey: string): boolean {
    const fullPath = path.resolve(this.uploadsDir, relativeKey);
    return fs.existsSync(fullPath);
  }

  /**
   * Get public or backend URL for a file key.
   */
  getFileUrl(relativeKey: string): string {
    const backendUrl = process.env.BACKEND_URL || process.env.APP_URL || 'http://localhost:5000';
    const cleanKey = relativeKey.replace(/^\/+/, '');
    const pathWithUploads = cleanKey.startsWith('uploads/') ? cleanKey : `uploads/${cleanKey}`;
    return `${backendUrl.replace(/\/+$/, '')}/${pathWithUploads}`;
  }
}
