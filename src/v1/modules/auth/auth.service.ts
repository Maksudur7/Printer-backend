import { Injectable, UnauthorizedException, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RegisterDto, LoginDto } from './dto/auth.dto';
import { UserRole } from '@prisma/client';

import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';

import { jwtSecret } from '../../shared/guards/jwt-auth.guard';

// Precomputed bcrypt hash of a random string; only for login timing.
const DUMMY_BCRYPT_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService) {}

  private generateToken(user: { id: string; email: string; role: string; isApproved: boolean }) {
    return jwt.sign(
      { sub: user.id, email: user.email, role: user.role, isApproved: user.isApproved },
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
      throw new UnauthorizedException('Invalid email or password.');
    }

    // NOTE: We allow login even if not approved,
    // so the frontend can redirect to the /pending page.
    const token = this.generateToken(user);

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
  async updateUser(userId: string, data: { name?: string; isApproved?: boolean }) {
    if (data.name !== undefined && typeof data.name !== 'string') {
      throw new BadRequestException('name must be a string');
    }
    if (data.isApproved !== undefined && typeof data.isApproved !== 'boolean') {
      throw new BadRequestException('isApproved must be a boolean');
    }
    const safe = {
      ...(data.name !== undefined ? { name: data.name.slice(0, 200) } : {}),
      ...(data.isApproved !== undefined ? { isApproved: data.isApproved } : {}),
    };
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');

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
