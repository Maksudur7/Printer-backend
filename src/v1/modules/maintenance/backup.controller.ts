import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import type { Response } from 'express';
import { BackupService } from './backup.service';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import * as fs from 'fs';

@Controller('v1/admin/backup')
export class BackupController {
  constructor(private readonly backupService: BackupService) {}

  /**
   * Get backup stats & list of existing backup files
   */
  @UseGuards(JwtAuthGuard)
  @Get('stats')
  async getStats() {
    return this.backupService.getBackupStats();
  }

  /**
   * Manually trigger an immediate database backup
   */
  @UseGuards(JwtAuthGuard)
  @Post('run')
  @HttpCode(HttpStatus.OK)
  async triggerBackup() {
    const backupPath = await this.backupService.dumpDatabase();
    const stats = await this.backupService.getBackupStats();
    return {
      success: true,
      message: 'Database backup completed successfully',
      path: backupPath,
      latest: stats.latest,
    };
  }

  /**
   * Manually trigger file retention cleanup
   */
  @UseGuards(JwtAuthGuard)
  @Post('cleanup')
  @HttpCode(HttpStatus.OK)
  async triggerCleanup() {
    const result = await this.backupService.runFileCleanup();
    return {
      success: true,
      message: 'File retention cleanup completed',
      ...result,
    };
  }

  /**
   * Restore database from a specified backup archive
   */
  @UseGuards(JwtAuthGuard)
  @Post('restore')
  @HttpCode(HttpStatus.OK)
  async restoreBackup(@Body('filename') filename: string) {
    if (!filename) {
      throw new BadRequestException('Backup filename is required for restore');
    }
    return this.backupService.restoreFromBackup(filename);
  }

  /**
   * Download a backup file directly
   */
  @UseGuards(JwtAuthGuard)
  @Get('download/:filename')
  async downloadBackup(
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    const fullPath = this.backupService.getBackupFilePath(filename);
    return res.download(fullPath, filename);
  }

  /**
   * Delete an unwanted backup archive
   */
  @UseGuards(JwtAuthGuard)
  @Delete(':filename')
  async deleteBackup(@Param('filename') filename: string) {
    const fullPath = this.backupService.getBackupFilePath(filename);
    fs.unlinkSync(fullPath);
    return {
      success: true,
      message: `Backup ${filename} deleted`,
    };
  }
}
