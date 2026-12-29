import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RegisterDto, LoginDto } from './dto/auth.dto';
export declare class AuthService {
    private prisma;
    private audit?;
    constructor(prisma: PrismaService, audit?: AuditService | undefined);
    private generateToken;
    register(dto: RegisterDto): Promise<{
        message: string;
        user: {
            id: string;
            email: string;
            name: string | null;
            role: import("@prisma/client").$Enums.UserRole;
            isApproved: boolean;
        };
    }>;
    login(dto: LoginDto): Promise<{
        token: string;
        user: {
            id: string;
            email: string;
            name: string | null;
            role: import("@prisma/client").$Enums.UserRole;
            isApproved: boolean;
        };
    }>;
    deleteUser(userId: string, actorId?: string): Promise<{
        message: string;
    }>;
    updateUser(userId: string, data: {
        name?: string;
        isApproved?: boolean;
        role?: string;
    }, actorId?: string): Promise<{
        message: string;
        user: {
            id: string;
            email: string;
            name: string | null;
            role: import("@prisma/client").$Enums.UserRole;
            isApproved: boolean;
        };
    }>;
    getAllUsers(): Promise<{
        name: string | null;
        id: string;
        createdAt: Date;
        role: import("@prisma/client").$Enums.UserRole;
        email: string;
        isApproved: boolean;
    }[]>;
    private hashResetToken;
    private assertPasswordPolicy;
    logout(actor: {
        sub: string;
        email?: string;
        role?: string;
    }): Promise<{
        message: string;
    }>;
    revokeSessions(actor: {
        sub: string;
        email?: string;
        role?: string;
    }, userId: string): Promise<{
        message: string;
    }>;
    changePassword(actor: {
        sub: string;
        email?: string;
        role?: string;
    }, currentPassword: string, newPassword: string): Promise<{
        message: string;
        token: string;
        user: {
            id: string;
            email: string;
            name: string | null;
            role: import("@prisma/client").$Enums.UserRole;
            isApproved: boolean;
        };
    }>;
    private createResetToken;
    forgotPassword(emailRaw: string): Promise<{
        emailEnabled: boolean;
        message: string;
    }>;
    issueResetLink(actor: {
        sub: string;
        email?: string;
        role?: string;
    }, userId: string): Promise<{
        resetToken: string;
        expiresAt: Date;
        email: string;
    }>;
    resetPassword(tokenRaw: string, newPassword: string): Promise<{
        message: string;
    }>;
    getProfile(userId: string): Promise<{
        name: string | null;
        id: string;
        createdAt: Date;
        role: import("@prisma/client").$Enums.UserRole;
        email: string;
        isApproved: boolean;
    }>;
}
