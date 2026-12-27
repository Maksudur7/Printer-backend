import {
  Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Res,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';
import { SuitsService } from './suits.service';

// Customers and the image service read; only admins change.
@Controller('v1/suits')
export class SuitsController {
  constructor(private readonly suits: SuitsService) {}

  @Get()
  list() {
    return this.suits.list();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('admin/all')
  listAll() {
    return this.suits.list(true);
  }

  @Get(':id/image')
  async image(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { data, neck } = await this.suits.image(id);
    res.set({
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
      'X-Suit-Neck': neck,
      // The web app is on another origin and shows these as images.
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    res.send(data);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 8 * 1024 * 1024 } }))
  create(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: Record<string, unknown>,
  ) {
    return this.suits.create(file, body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body('active') active: unknown) {
    return this.suits.setActive(id, active === true);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.suits.remove(id);
  }
}
