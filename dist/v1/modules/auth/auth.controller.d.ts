import { AuthService } from './auth.service';
import { RegisterDto, LoginDto, ChangePasswordDto, ForgotPasswordDto, ResetPasswordDto } from './dto/auth.dto';
import { AuditService } from '../../common/audit.service';
export declare class AuthController {
    private readonly authService;
    private readonly audit?;
    constructor(authService: AuthService, audit?: AuditService | undefined);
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
    login(dto: LoginDto, req: any, res: any): Promise<Omit<{
        token: string;
        user: {
            id: string;
            email: string;
            name: string | null;
            role: import("@prisma/client").$Enums.UserRole;
            isApproved: boolean;
        };
    }, "token">>;
    private signedIn;
    logout(req: any, res: any): Promise<{
        message: string;
    }>;
    changePassword(req: any, dto: ChangePasswordDto, res: any): Promise<Omit<{
        message: string;
        token: string;
        user: {
            id: string;
            email: string;
            name: string | null;
            role: import("@prisma/client").$Enums.UserRole;
            isApproved: boolean;
        };
    }, "token">>;
    forgotPassword(dto: ForgotPasswordDto): Promise<{
        emailEnabled: boolean;
        message: string;
    }>;
    resetPassword(dto: ResetPasswordDto): Promise<{
        message: string;
    }>;
    auditLog(limit?: string, offset?: string, action?: string): Promise<{
        total: any;
        limit: number;
        offset: number;
        entries: any;
    }>;
    getMe(req: any): Promise<{
        name: string | null;
        id: string;
        createdAt: Date;
        role: import("@prisma/client").$Enums.UserRole;
        email: string;
        isApproved: boolean;
    }>;
    getAll(): Promise<{
        name: string | null;
        id: string;
        createdAt: Date;
        role: import("@prisma/client").$Enums.UserRole;
        email: string;
        isApproved: boolean;
    }[]>;
    getAllUsers(): Promise<{
        name: string | null;
        id: string;
        createdAt: Date;
        role: import("@prisma/client").$Enums.UserRole;
        email: string;
        isApproved: boolean;
    }[]>;
    deleteUser(id: string, req: any): Promise<{
        message: string;
    }>;
    revokeSessions(id: string, req: any): Promise<{
        message: string;
    }>;
    resetLink(id: string, req: any): Promise<{
        resetToken: string;
        expiresAt: Date;
        email: string;
    }>;
    updateUser(id: string, body: {
        name?: string;
        isApproved?: boolean;
        role?: string;
    }, req: any): Promise<{
        message: string;
        user: {
            id: string;
            email: string;
            name: string | null;
            role: import("@prisma/client").$Enums.UserRole;
            isApproved: boolean;
        };
    }>;
}
