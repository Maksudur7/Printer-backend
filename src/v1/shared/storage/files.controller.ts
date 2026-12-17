import { Controller, Get, Query, Res, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import * as fs from 'fs';
import { StorageService } from './storage.service';

/** Signed download only. Public /uploads static serving is removed. */
@Controller('v1/files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  @Get('download')
  async download(@Query('key') key: string, @Query('exp') exp: string,
                 @Query('sig') sig: string, @Res() res: Response) {
    if (!key || !this.storage.verifyLocalSig(key, parseInt(exp, 10), sig)) {
      throw new ForbiddenException('Invalid or expired download link');
    }
    if (this.storage.s3Configured()) {
      return res.redirect(this.storage.getSignedUrl(key, 900));
    }
    const full = this.storage.localPath(key);
    if (!fs.existsSync(full)) throw new NotFoundException('File not found');
    return res.download(full);
  }
}
