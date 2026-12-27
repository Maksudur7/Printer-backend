import { Injectable, Optional, UnauthorizedException, BadRequestException, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RegisterDto, LoginDto } from './dto/auth.dto';

import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';

import { jwtSecret } from '../../shared/guards/jwt-auth.guard';

// Precomputed bcrypt hash of a random string; only for login timing.
const DUMMY_BCRYPT_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, @Optional() private audit?: AuditService) {}

  private generateToken(user: { id: string; email: string; role: string; isApproved: boolean; tokenVersion?: number }) {
    return jwt.sign(
      // tv = tokenVersion: bumping it in the DB revokes this token.
      { sub: user.id, email: user.email, role: user.role, isApproved: user.isApproved, tv: user.tokenVersion ?? 0 },
      jwtSecret(),
      { algorithm: 'HS256', expiresIn: '7d' }
    );
  }

  // ১. রেজিস্ট্রেশন (Admin হিসেবে)
  async register(dto: RegisterDto) {
    dto = { ...dto, email: dto.email.trim().toLowerCase(),
      name: dto.name?.trim().slice(0, 200) };
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existingUser) {
      throw new BadRequestException('This email is already registered.');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        password: hashedPassword,
        name: dto.name,
        role: 'ADMIN',
        isApproved: false, // Must wait for Super Admin approval
      },
    });

    return {
      message: 'Registration successful. Please wait for Super Admin approval.',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isApproved: user.isApproved,
      },
    };
  }

  // ২. লগইন (Token সহ রিটার্ন করবে)
  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });

    if (!user) {
      // Dummy compare so unknown-email and wrong-password take similar
      // time (user-enumeration timing side channel).
      await bcrypt.compare(dto.password, DUMMY_BCRYPT_HASH);
      throw new UnauthorizedException('Invalid email or password.');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.password);

    if (!isPasswordValid) {
      await this.audit?.log({ actorId: user.id, actorEmail: user.email,
        actorRole: user.role, action: 'auth.login.failed',
        method: 'POST', path: '/v1/auth/login', statusCode: 401 });
      throw new UnauthorizedException('Invalid email or password.');
    }

    // NOTE: We allow login even if not approved,
    // so the frontend can redirect to the /pending page.
    const token = this.generateToken(user);
    await this.audit?.log({ actorId: user.id, actorEmail: user.email,
      actorRole: user.role, action: 'auth.login',
      method: 'POST', path: '/v1/auth/login', statusCode: 200 });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isApproved: user.isApproved,
      },
    };
  }




  // ৪.৩ ইউজার ডিলিট করা
  async deleteUser(userId: string, actorId?: string) {
    if (actorId && actorId === userId) {
      throw new BadRequestException('You cannot delete your own account.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');
    if (user.role === 'SUPER_ADMIN') {
      const supers = await this.prisma.user.count({
        where: { role: 'SUPER_ADMIN' },
      });
      if (supers <= 1) {
        throw new BadRequestException('Cannot delete the last SUPER_ADMIN.');
      }
    }

    await this.prisma.user.delete({ where: { id: userId } });
    return { message: 'User deleted successfully.' };
  }

  // ৫. ইউজার আপডেট করা (Admin/User profile update) — whitelist safe fields only
  async updateUser(
    userId: string,
    data: { name?: string; isApproved?: boolean; role?: string },
    actorId?: string,
  ) {
    if (data.name !== undefined && typeof data.name !== 'string') {
      throw new BadRequestException('name must be a string');
    }
    if (data.isApproved !== undefined && typeof data.isApproved !== 'boolean') {
      throw new BadRequestException('isApproved must be a boolean');
    }
    const ROLES = ['ADMIN', 'SUPER_ADMIN', 'OPERATOR', 'USER'];
    if (data.role !== undefined && !ROLES.includes(data.role)) {
      throw new BadRequestException('role is invalid');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');
    const roleChanges = data.role !== undefined && data.role !== user.role;
    const approvalChanges =
      data.isApproved !== undefined && data.isApproved !== user.isApproved;
    if (roleChanges && user.role === 'SUPER_ADMIN') {
      if (actorId === userId) {
        throw new BadRequestException('You cannot demote your own account.');
      }
      const supers = await this.prisma.user.count({
        where: { role: 'SUPER_ADMIN' },
      });
      if (supers <= 1) {
        throw new BadRequestException('Cannot demote the last SUPER_ADMIN.');
      }
    }
    const safe: any = {
      ...(data.name !== undefined ? { name: data.name.slice(0, 200) } : {}),
      ...(data.isApproved !== undefined ? { isApproved: data.isApproved } : {}),
      ...(data.role !== undefined ? { role: data.role } : {}),
      // Demote / un-approve / promote: old tokens carry stale claims,
      // revoke them all so the new role applies from next login.
      ...(roleChanges || approvalChanges
        ? { tokenVersion: { increment: 1 } }
        : {}),
    };

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: safe,
    });

    return {
      message: 'User updated successfully.',
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        name: updatedUser.name,
        role: updatedUser.role,
        isApproved: updatedUser.isApproved,
      },
    };
  }

  // ৭. সব ইউজারের লিস্ট
  async getAllUsers() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isApproved: true,
        createdAt: true
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  // ── Gap wave-2: revocation, password change/reset ──────────────────

  private hashResetToken(token: string): string {
    return createHash('sha256').update(String(token)).digest('hex');
  }

  private assertPasswordPolicy(password: unknown): string {
    const pw = String(password ?? '');
    if (pw.length < 8 || pw.length > 72) {
      throw new BadRequestException(
        'Password must be 8-72 characters.',
      );
    }
    return pw;
  }

  /** Logout everywhere: bump tokenVersion, every issued token dies. */
  async logout(actor: { sub: string; email?: string; role?: string }) {
    await this.prisma.user.update({
      where: { id: actor.sub },
      data: { tokenVersion: { increment: 1 } } as any,
    });
    await this.audit?.log({
      actorId: actor.sub, actorEmail: actor.email, actorRole: actor.role,
      action: 'auth.logout', method: 'POST', path: '/v1/auth/logout',
      statusCode: 200,
    });
    return { message: 'Logged out. All sessions revoked.' };
  }

  /** Super-admin: kill a user's sessions without deleting them. */
  async revokeSessions(
    actor: { sub: string; email?: string; role?: string },
    userId: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');
    await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } } as any,
    });
    await this.audit?.log({
      actorId: actor.sub, actorEmail: actor.email, actorRole: actor.role,
      action: 'auth.revoke-sessions', method: 'POST',
      path: `/v1/auth/user/${userId}/revoke-sessions`,
      targetType: 'user', targetId: userId, statusCode: 200,
      details: { targetEmail: user.email },
    });
    return { message: 'All sessions revoked for this user.' };
  }

  /** Change own password: verifies current, revokes other sessions,
   *  returns a fresh token so this session continues. */
  async changePassword(
    actor: { sub: string; email?: string; role?: string },
    currentPassword: string,
    newPassword: string,
  ) {
    const pw = this.assertPasswordPolicy(newPassword);
    const user = await this.prisma.user.findUnique({
      where: { id: actor.sub },
    });
    if (!user) throw new NotFoundException('User not found.');
    const ok = await bcrypt.compare(String(currentPassword ?? ''), user.password);
    if (!ok) throw new UnauthorizedException('Current password is wrong.');
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        password: await bcrypt.hash(pw, 10),
        tokenVersion: { increment: 1 },
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
      } as any,
    });
    await this.audit?.log({
      actorId: user.id, actorEmail: user.email, actorRole: user.role,
      action: 'auth.change-password', method: 'POST',
      path: '/v1/auth/change-password', statusCode: 200,
    });
    return {
      message: 'Password changed. Other sessions revoked.',
      token: this.generateToken(updated as any),
      user: {
        id: updated.id, email: updated.email, name: updated.name,
        role: updated.role, isApproved: updated.isApproved,
      },
    };
  }

  private async createResetToken(userId: string): Promise<{
    token: string;
    expiresAt: Date;
  }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordResetTokenHash: this.hashResetToken(token),
        passwordResetExpiresAt: expiresAt,
      } as any,
    });
    return { token, expiresAt };
  }

  /**
   * Forgot password: always the same generic answer (no account
   * enumeration). The one-time token is delivered only through the
   * operator's PASSWORD_RESET_WEBHOOK_URL mailer when configured;
   * otherwise a super admin issues a reset link from the panel.
   * The token is never returned by this endpoint.
   */
  async forgotPassword(emailRaw: string) {
    const email = String(emailRaw ?? '').trim().toLowerCase();
    const user = email
      ? await this.prisma.user.findUnique({ where: { email } }).catch(() => null)
      : null;
    const webhook = (process.env.PASSWORD_RESET_WEBHOOK_URL || '').trim();
    if (user && (user.isApproved || user.role === 'SUPER_ADMIN')) {
      const { token, expiresAt } = await this.createResetToken(user.id);
      if (webhook) {
        await fetch(webhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: user.email, resetToken: token, expiresAt }),
          signal: AbortSignal.timeout(10000),
        }).catch(() => null);
      }
      await this.audit?.log({
        actorId: user.id, actorEmail: user.email, actorRole: user.role,
        action: 'auth.forgot-password', method: 'POST',
        path: '/v1/auth/forgot-password', statusCode: 200,
        details: { deliveredViaWebhook: Boolean(webhook) },
      });
    }
    return {
      // The same for every email, so it never tells who has an account.
      emailEnabled: Boolean(webhook),
      message:
        'If this email has an approved account, a reset link will be sent. ' +
        'Otherwise ask a super admin for a reset link.',
    };
  }

  /** Super-admin issues a one-time reset token, shown exactly once. */
  async issueResetLink(
    actor: { sub: string; email?: string; role?: string },
    userId: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');
    const { token, expiresAt } = await this.createResetToken(user.id);
    await this.audit?.log({
      actorId: actor.sub, actorEmail: actor.email, actorRole: actor.role,
      action: 'auth.reset-link', method: 'POST',
      path: `/v1/auth/user/${userId}/reset-link`,
      targetType: 'user', targetId: userId, statusCode: 200,
      details: { targetEmail: user.email },
    });
    return { resetToken: token, expiresAt, email: user.email };
  }

  /** Consume a reset token: set password, revoke every session. */
  async resetPassword(tokenRaw: string, newPassword: string) {
    const pw = this.assertPasswordPolicy(newPassword);
    const token = String(tokenRaw ?? '').trim();
    if (!token) throw new BadRequestException('Reset token is required.');
    const hash = this.hashResetToken(token);
    const user: any = await (this.prisma.user as any)
      .findFirst({ where: { passwordResetTokenHash: hash } })
      .catch(() => null);
    const stored = String(user?.passwordResetTokenHash || '');
    const matches =
      stored.length === hash.length &&
      timingSafeEqual(Buffer.from(stored), Buffer.from(hash));
    if (!user || !matches) {
      throw new BadRequestException('Reset link is invalid or already used.');
    }
    if (
      !user.passwordResetExpiresAt ||
      new Date(user.passwordResetExpiresAt).getTime() < Date.now()
    ) {
      throw new BadRequestException('Reset link has expired. Ask for a new one.');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        password: await bcrypt.hash(pw, 10),
        tokenVersion: { increment: 1 },
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
      } as any,
    });
    await this.audit?.log({
      actorId: user.id, actorEmail: user.email, actorRole: user.role,
      action: 'auth.reset-password', method: 'POST',
      path: '/v1/auth/reset-password', statusCode: 200,
    });
    return { message: 'Password reset. Please log in with the new password.' };
  }

  // ৮. কারেন্ট ইউজারের প্রোফাইল
  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, role: true, isApproved: true, createdAt: true },
    });

    if (!user) throw new NotFoundException('User not found.');
    return user;
  }
}
