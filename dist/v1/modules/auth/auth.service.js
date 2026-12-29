"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const audit_service_1 = require("../../common/audit.service");
const prisma_service_1 = require("../../shared/prisma/prisma.service");
const bcrypt = __importStar(require("bcrypt"));
const jwt = __importStar(require("jsonwebtoken"));
const jwt_auth_guard_1 = require("../../shared/guards/jwt-auth.guard");
const DUMMY_BCRYPT_HASH = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
let AuthService = class AuthService {
    prisma;
    audit;
    constructor(prisma, audit) {
        this.prisma = prisma;
        this.audit = audit;
    }
    generateToken(user) {
        return jwt.sign({ sub: user.id, email: user.email, role: user.role, isApproved: user.isApproved, tv: user.tokenVersion ?? 0 }, (0, jwt_auth_guard_1.jwtSecret)(), { algorithm: 'HS256', expiresIn: '7d' });
    }
    async register(dto) {
        dto = { ...dto, email: dto.email.trim().toLowerCase(),
            name: dto.name?.trim().slice(0, 200) };
        const existingUser = await this.prisma.user.findUnique({
            where: { email: dto.email },
        });
        if (existingUser) {
            throw new common_1.BadRequestException('This email is already registered.');
        }
        const hashedPassword = await bcrypt.hash(dto.password, 10);
        const user = await this.prisma.user.create({
            data: {
                email: dto.email,
                password: hashedPassword,
                name: dto.name,
                role: 'ADMIN',
                isApproved: false,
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
    async login(dto) {
        const user = await this.prisma.user.findUnique({
            where: { email: dto.email.trim().toLowerCase() },
        });
        if (!user) {
            await bcrypt.compare(dto.password, DUMMY_BCRYPT_HASH);
            throw new common_1.UnauthorizedException('Invalid email or password.');
        }
        const isPasswordValid = await bcrypt.compare(dto.password, user.password);
        if (!isPasswordValid) {
            await this.audit?.log({ actorId: user.id, actorEmail: user.email,
                actorRole: user.role, action: 'auth.login.failed',
                method: 'POST', path: '/v1/auth/login', statusCode: 401 });
            throw new common_1.UnauthorizedException('Invalid email or password.');
        }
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
    async deleteUser(userId, actorId) {
        if (actorId && actorId === userId) {
            throw new common_1.BadRequestException('You cannot delete your own account.');
        }
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user)
            throw new common_1.NotFoundException('User not found.');
        if (user.role === 'SUPER_ADMIN') {
            const supers = await this.prisma.user.count({
                where: { role: 'SUPER_ADMIN' },
            });
            if (supers <= 1) {
                throw new common_1.BadRequestException('Cannot delete the last SUPER_ADMIN.');
            }
        }
        await this.prisma.user.delete({ where: { id: userId } });
        return { message: 'User deleted successfully.' };
    }
    async updateUser(userId, data, actorId) {
        if (data.name !== undefined && typeof data.name !== 'string') {
            throw new common_1.BadRequestException('name must be a string');
        }
        if (data.isApproved !== undefined && typeof data.isApproved !== 'boolean') {
            throw new common_1.BadRequestException('isApproved must be a boolean');
        }
        const ROLES = ['ADMIN', 'SUPER_ADMIN', 'OPERATOR', 'USER'];
        if (data.role !== undefined && !ROLES.includes(data.role)) {
            throw new common_1.BadRequestException('role is invalid');
        }
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user)
            throw new common_1.NotFoundException('User not found.');
        const roleChanges = data.role !== undefined && data.role !== user.role;
        const approvalChanges = data.isApproved !== undefined && data.isApproved !== user.isApproved;
        if (roleChanges && user.role === 'SUPER_ADMIN') {
            if (actorId === userId) {
                throw new common_1.BadRequestException('You cannot demote your own account.');
            }
            const supers = await this.prisma.user.count({
                where: { role: 'SUPER_ADMIN' },
            });
            if (supers <= 1) {
                throw new common_1.BadRequestException('Cannot demote the last SUPER_ADMIN.');
            }
        }
        const safe = {
            ...(data.name !== undefined ? { name: data.name.slice(0, 200) } : {}),
            ...(data.isApproved !== undefined ? { isApproved: data.isApproved } : {}),
            ...(data.role !== undefined ? { role: data.role } : {}),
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
    hashResetToken(token) {
        return (0, crypto_1.createHash)('sha256').update(String(token)).digest('hex');
    }
    assertPasswordPolicy(password) {
        const pw = String(password ?? '');
        if (pw.length < 8 || pw.length > 72) {
            throw new common_1.BadRequestException('Password must be 8-72 characters.');
        }
        return pw;
    }
    async logout(actor) {
        await this.prisma.user.update({
            where: { id: actor.sub },
            data: { tokenVersion: { increment: 1 } },
        });
        await this.audit?.log({
            actorId: actor.sub, actorEmail: actor.email, actorRole: actor.role,
            action: 'auth.logout', method: 'POST', path: '/v1/auth/logout',
            statusCode: 200,
        });
        return { message: 'Logged out. All sessions revoked.' };
    }
    async revokeSessions(actor, userId) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user)
            throw new common_1.NotFoundException('User not found.');
        await this.prisma.user.update({
            where: { id: userId },
            data: { tokenVersion: { increment: 1 } },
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
    async changePassword(actor, currentPassword, newPassword) {
        const pw = this.assertPasswordPolicy(newPassword);
        const user = await this.prisma.user.findUnique({
            where: { id: actor.sub },
        });
        if (!user)
            throw new common_1.NotFoundException('User not found.');
        const ok = await bcrypt.compare(String(currentPassword ?? ''), user.password);
        if (!ok)
            throw new common_1.UnauthorizedException('Current password is wrong.');
        const updated = await this.prisma.user.update({
            where: { id: user.id },
            data: {
                password: await bcrypt.hash(pw, 10),
                tokenVersion: { increment: 1 },
                passwordResetTokenHash: null,
                passwordResetExpiresAt: null,
            },
        });
        await this.audit?.log({
            actorId: user.id, actorEmail: user.email, actorRole: user.role,
            action: 'auth.change-password', method: 'POST',
            path: '/v1/auth/change-password', statusCode: 200,
        });
        return {
            message: 'Password changed. Other sessions revoked.',
            token: this.generateToken(updated),
            user: {
                id: updated.id, email: updated.email, name: updated.name,
                role: updated.role, isApproved: updated.isApproved,
            },
        };
    }
    async createResetToken(userId) {
        const token = (0, crypto_1.randomBytes)(32).toString('base64url');
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
        await this.prisma.user.update({
            where: { id: userId },
            data: {
                passwordResetTokenHash: this.hashResetToken(token),
                passwordResetExpiresAt: expiresAt,
            },
        });
        return { token, expiresAt };
    }
    async forgotPassword(emailRaw) {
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
            emailEnabled: Boolean(webhook),
            message: 'If this email has an approved account, a reset link will be sent. ' +
                'Otherwise ask a super admin for a reset link.',
        };
    }
    async issueResetLink(actor, userId) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user)
            throw new common_1.NotFoundException('User not found.');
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
    async resetPassword(tokenRaw, newPassword) {
        const pw = this.assertPasswordPolicy(newPassword);
        const token = String(tokenRaw ?? '').trim();
        if (!token)
            throw new common_1.BadRequestException('Reset token is required.');
        const hash = this.hashResetToken(token);
        const user = await this.prisma.user
            .findFirst({ where: { passwordResetTokenHash: hash } })
            .catch(() => null);
        const stored = String(user?.passwordResetTokenHash || '');
        const matches = stored.length === hash.length &&
            (0, crypto_1.timingSafeEqual)(Buffer.from(stored), Buffer.from(hash));
        if (!user || !matches) {
            throw new common_1.BadRequestException('Reset link is invalid or already used.');
        }
        if (!user.passwordResetExpiresAt ||
            new Date(user.passwordResetExpiresAt).getTime() < Date.now()) {
            throw new common_1.BadRequestException('Reset link has expired. Ask for a new one.');
        }
        await this.prisma.user.update({
            where: { id: user.id },
            data: {
                password: await bcrypt.hash(pw, 10),
                tokenVersion: { increment: 1 },
                passwordResetTokenHash: null,
                passwordResetExpiresAt: null,
            },
        });
        await this.audit?.log({
            actorId: user.id, actorEmail: user.email, actorRole: user.role,
            action: 'auth.reset-password', method: 'POST',
            path: '/v1/auth/reset-password', statusCode: 200,
        });
        return { message: 'Password reset. Please log in with the new password.' };
    }
    async getProfile(userId) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, email: true, name: true, role: true, isApproved: true, createdAt: true },
        });
        if (!user)
            throw new common_1.NotFoundException('User not found.');
        return user;
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, audit_service_1.AuditService])
], AuthService);
//# sourceMappingURL=auth.service.js.map