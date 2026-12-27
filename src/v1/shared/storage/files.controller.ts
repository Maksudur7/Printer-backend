import { Controller, Get, Query, Res, Headers, Optional, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import * as fs from 'fs';
import { StorageService } from './storage.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AMBIGUOUS_OWNER,
  TEMPLATE_ASSET_OWNER,
  findFileOwnerKioskId,
} from './file-ownership';

/** Signed download only. Public /uploads static serving is removed. */
@Controller('v1/files')
export class FilesController {
  constructor(
    private readonly storage: StorageService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Get('download')
  async download(@Query('key') key: string, @Query('exp') exp: string,
                 @Query('sig') sig: string, @Query('scope') scope: string,
                 @Headers('x-device-id') deviceId: string,
                 @Res() res: Response) {
    if (!key || !this.storage.verifyLocalSig(key, parseInt(exp, 10), sig, scope)) {
      throw new ForbiddenException('Invalid or expired download link');
    }
    // The web app is on another origin and shows these as images. The
    // signature is what protects the file, so this route alone allows it.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    // Shop-scoped link: the scope is inside the signature (cannot be
    // swapped), a presented device id must match it, and the file
    // must actually belong to that shop's orders/jobs. A scoped link
    // minted for the wrong shop therefore still cannot fetch the file.
    const scopeId = String(scope || '').trim();
    if (scopeId) {
      if (deviceId && String(deviceId).trim() !== scopeId) {
        throw new ForbiddenException('Download link belongs to another shop');
      }
      if (this.prisma) {
        const owner = await findFileOwnerKioskId(this.prisma, key);
        if (owner !== scopeId) {
          throw new ForbiddenException('Download link belongs to another shop');
        }
      }
    } else if (this.prisma && deviceId) {
      // Unscoped (legacy) link presented by an identified kiosk:
      // still enforce own-shop ownership when the file has an owner.
      const owner = await findFileOwnerKioskId(this.prisma, key);
      if (
        owner &&
        owner !== TEMPLATE_ASSET_OWNER &&
        (owner === AMBIGUOUS_OWNER || owner !== String(deviceId).trim())
      ) {
        throw new ForbiddenException('File belongs to another shop');
      }
    }
    if (this.storage.s3Configured()) {
      return res.redirect(this.storage.getSignedUrl(key, 900));
    }
    const full = this.storage.localPath(key);
    if (!fs.existsSync(full)) throw new NotFoundException('File not found');
    return res.download(full);
  }
}
