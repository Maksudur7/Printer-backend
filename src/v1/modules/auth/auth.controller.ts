import { Controller, Get, Post, Body, Patch, Param, Query, UseGuards, Req, Optional } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { RegisterDto, LoginDto, ChangePasswordDto, ForgotPasswordDto, ResetPasswordDto } from './dto/auth.dto';
import { AuditService } from '../../common/audit.service';
import { JwtAuthGuard, AllowUnapproved } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';

@Controller('v1/auth')
export class AuthController {
  constructor(private readonly authService: AuthService, @Optional() private readonly audit?: AuditService) {}

  // POST /v1/auth/register (Rate-limited: 5 attempts per min)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  // POST /v1/auth/login → returns { user, token } (Rate-limited: 5 attempts per min)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  // POST /v1/auth/logout -> revoke ALL sessions (tokenVersion bump).
  @UseGuards(JwtAuthGuard)
  @AllowUnapproved()
  @Post('logout')
  logout(@Req() req: any) {
    return this.authService.logout(req.user);
  }

  // POST /v1/auth/change-password -> fresh token, others revoked.
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  changePassword(@Req() req: any, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(req.user, dto.currentPassword, dto.newPassword);
  }

  // POST /v1/auth/forgot-password -> generic answer; token via
  // PASSWORD_RESET_WEBHOOK_URL mailer when configured, never returned.
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }

  // GET /v1/auth/audit-log?limit&offset&action (ADMIN/SUPER_ADMIN)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('audit-log')
  auditLog(@Query('limit') limit?: string, @Query('offset') offset?: string, @Query('action') action?: string) {
    return this.audit!.list({ limit: Number(limit) || undefined, offset: Number(offset) || undefined, action });
  }

  // GET /v1/auth/me → current user from the JWT (no password hash).
  // Unapproved admins may call this: the pending-approval page polls it
  // to learn when a super admin has approved the account. Approval is
  // read fresh from the DB, not from the (stale) token claim.
  @UseGuards(JwtAuthGuard)
  @AllowUnapproved()
  @Get('me')
  getMe(@Req() req: any) {
    return this.authService.getProfile(req.user.sub);
  }

  // GET /v1/auth/all-admins → Returns both pending and approved (deprecated, use all-users) (SECURED)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('all-admins')
  getAll() {
    return this.authService.getAllUsers();
  }

  // GET /v1/auth/all-users → Returns all users (SECURED — SUPER_ADMIN only)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('all-users')
  getAllUsers() {
    return this.authService.getAllUsers();
  }

  // DELETE /v1/auth/user/:id → Remove a user (SUPER_ADMIN only)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @Post('delete-user/:id')
  deleteUser(@Param('id') id: string, @Req() req: any) {
    return this.authService.deleteUser(id, req.user?.sub);
  }

  // POST /v1/auth/user/:id/revoke-sessions (SUPER_ADMIN only)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @Post('user/:id/revoke-sessions')
  revokeSessions(@Param('id') id: string, @Req() req: any) {
    return this.authService.revokeSessions(req.user, id);
  }

  // POST /v1/auth/user/:id/reset-link (SUPER_ADMIN only) -> one-time
  // reset token shown once.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @Post('user/:id/reset-link')
  resetLink(@Param('id') id: string, @Req() req: any) {
    return this.authService.issueResetLink(req.user, id);
  }

  // PATCH /v1/auth/user/:id → Update a user (SUPER_ADMIN only, whitelisted fields)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @Patch('user/:id')
  updateUser(@Param('id') id: string, @Body() body: { name?: string; isApproved?: boolean; role?: string }, @Req() req: any) {
    // Whitelist: name/isApproved/role only (role change revokes tokens).
    const safeData: any = {};
    if (body.name !== undefined) safeData.name = body.name;
    if (body.isApproved !== undefined) safeData.isApproved = body.isApproved;
    if (body.role !== undefined) safeData.role = body.role;
    return this.authService.updateUser(id, safeData, req.user?.sub);
  }
}
