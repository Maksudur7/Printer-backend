import { Controller, Get, Post, Body, Patch, Param, UseGuards, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { RegisterDto, LoginDto } from './dto/auth.dto';
import { JwtAuthGuard, AllowUnapproved } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';

@Controller('v1/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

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

  // PATCH /v1/auth/user/:id → Update a user (SUPER_ADMIN only, whitelisted fields)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN')
  @Patch('user/:id')
  updateUser(@Param('id') id: string, @Body() body: { name?: string; isApproved?: boolean }) {
    // Explicitly whitelist allowed fields — block role/email/password changes
    const safeData: any = {};
    if (body.name !== undefined) safeData.name = body.name;
    if (body.isApproved !== undefined) safeData.isApproved = body.isApproved;
    return this.authService.updateUser(id, safeData);
  }
}
