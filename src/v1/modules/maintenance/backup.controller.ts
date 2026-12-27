import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Res,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import type { Response } from 'express';
import { BackupService } from './backup.service';
import { AuditService } from '../../common/audit.service';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';
import * as fs from 'fs';

@Controller('v1/admin/backup')
@UseGuards(JwtAuthGuard, RolesGuard)
// A backup holds every password hash and shop secret: super admin only.
@Roles('SUPER_ADMIN')
export class BackupController {
  constructor(
    private readonly backupService: BackupService,
    private readonly audit: AuditService,
  ) {}

  /** Changes are audited automatically; reading a backup is recorded here. */
  private record(req: any, action: string, filename?: string) {
    return this.audit.log({
      actorId: req.user?.sub ?? null, actorEmail: req.user?.email ?? null,
      actorRole: req.user?.role ?? null, action, method: 'GET',
      path: '/v1/admin/backup', targetType: 'backup', targetId: filename ?? null,
      statusCode: 200,
    });
  }

  /**
   * Get backup stats & list of existing backup files
   */
  @Get('stats')
  async getStats(@Req() req: any) {
    await this.record(req, 'admin.backup.list');
    return this.backupService.getBackupStats();
  }

  /**
   * Manually trigger an immediate database backup
   */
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
  @Get('download/:filename')
  async downloadBackup(
    @Param('filename') filename: string,
    @Res() res: Response,
    @Req() req: any,
  ) {
    const fullPath = this.backupService.getBackupFilePath(filename);
    await this.record(req, 'admin.backup.download', filename);
    return res.download(fullPath, filename);
  }

  /**
   * Delete an unwanted backup archive
   */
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
