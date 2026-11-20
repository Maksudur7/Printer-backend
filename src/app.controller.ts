import { Controller, Get, Query, Res, BadRequestException } from '@nestjs/common';
import { AppService } from './app.service';
import { PrismaService } from './v1/shared/prisma/prisma.service';
import type { Response } from 'express';
import * as QRCode from 'qrcode';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly prismaService: PrismaService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  async healthCheck() {
    try {
      await this.prismaService.$queryRawUnsafe('SELECT 1');
      return { status: 'ok', timestamp: new Date().toISOString(), database: 'connected' };
    } catch (error) {
      return { status: 'error', timestamp: new Date().toISOString(), database: 'disconnected' };
    }
  }

  @Get('v1/qr')
  async getQrCode(@Query('text') text: string, @Res() res: Response) {
    if (!text) {
      throw new BadRequestException('text query parameter is required');
    }
    try {
      const buffer = await QRCode.toBuffer(text, {
        width: 300,
        margin: 2,
        color: {
          dark: '#000000',
          light: '#ffffff',
        },
      });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.end(buffer);
    } catch (err: any) {
      throw new BadRequestException(`QR Generation failed: ${err.message}`);
    }
  }
}
