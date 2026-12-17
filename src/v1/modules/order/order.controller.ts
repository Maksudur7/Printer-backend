import { FileInterceptor } from '@nestjs/platform-express';
import { OrderService } from './order.service';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { Controller, Delete, Get, Logger, Param, Patch, Post, UploadedFile, UseInterceptors, Body, Res, UseGuards, BadRequestException, Query } from '@nestjs/common';
import type { Response } from 'express';
import * as path from 'path';
import * as fs from 'fs';
import { UpdateOrderDto } from './dto/update-order.dto';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';
import { KioskAuthGuard, KioskOrAdminGuard } from '../../shared/guards/kiosk-auth.guard';
import { Throttle } from '@nestjs/throttler';
import { isAcceptedPrintUpload } from '../../common/utils/image-upload.util';

@Controller('v1/order')
export class OrderController {
  private readonly logger = new Logger(OrderController.name);
  constructor(private readonly orderService: OrderService) {}

  @UseGuards(KioskOrAdminGuard)
  @Get('download/:filename')
  async downloadFile(@Param('filename') filename: string, @Res() res: Response) {
    try {
      // Sanitize: strip directory components to prevent path traversal
      const safeFilename = path.basename(filename);
      const uploadsDir = path.resolve(process.cwd(), 'uploads');
      const resolvedPath = path.resolve(uploadsDir, safeFilename);

      // Verify path stays within uploads directory
      if (!resolvedPath.startsWith(uploadsDir + path.sep) && resolvedPath !== uploadsDir) {
        return res.status(403).json({ message: 'Access denied' });
      }

      if (!fs.existsSync(resolvedPath)) {
        this.logger.error(`File not found: ${resolvedPath}`);
        return res.status(404).json({ message: 'File not found' });
      }

      return res.download(resolvedPath, safeFilename, (err) => {
        if (err) {
          this.logger.error(`Download stream error: ${err.message}`);
          if (!res.headersSent) {
            res.status(500).send({ message: 'Error downloading file' });
          }
        }
      });
    } catch (error) {
      this.logger.error(`Controller error in downloadFile: ${error}`);
      return res.status(500).json({ message: 'Internal server error' });
    }
  }


  // Customer print upload (anonymous, QR-bound): throttled; HEIC/HEIF
  // accepted here and converted to JPEG in the service before storage.
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('upload')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: process.env.VERCEL ? '/tmp' : './uploads',
      filename: (req, file, cb) => {
        const randomName = require('crypto').randomBytes(16).toString('hex');
        // Extension from an allowlist, never raw client input
        // (stored-XSS / executable upload via crafted originalname).
        const ext = extname(file.originalname || '').toLowerCase();
        const safeExt = ['.pdf', '.jpg', '.jpeg', '.png', '.gif', '.bmp',
          '.tif', '.tiff', '.doc', '.docx', '.heic', '.heif'].includes(ext) ? ext : '.bin';
        cb(null, `${randomName}${safeExt}`);
      },
    }),
    limits: { fileSize: 50 * 1024 * 1024 }, // 50MB max
    fileFilter: (req, file, cb) => {
      if (!isAcceptedPrintUpload(file)) {
        return cb(new BadRequestException(
          'Only PDF, Word, and Image files allowed (including HEIC/HEIF)'), false);
      }
      cb(null, true);
    },
  }))
  async create(@UploadedFile() file: Express.Multer.File, @Body() body: any) {
    return await this.orderService.createOrder(body, file);
  }

  @UseGuards(KioskAuthGuard)
  @Get('pending/:kioskId')
  async getPending(@Param('kioskId') kioskId: string) {
    return await this.orderService.getPendingOrders(kioskId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get()
  async findAll(@Query('page') page?: string, @Query('limit') limit?: string) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 50;
    return await this.orderService.findAll(pageNum, limitNum);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return await this.orderService.findOne(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch(':id')
  async update(@Param('id') id: string, @Body() updateOrderDto: UpdateOrderDto) {
    return await this.orderService.update(id, updateOrderDto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Delete(':id')
  async remove(@Param('id') id: string) {
    return await this.orderService.remove(id);
  }
}
