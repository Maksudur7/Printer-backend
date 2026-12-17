import { PrismaService } from '../../shared/prisma/prisma.service';
import { RegisterDto, LoginDto } from './dto/auth.dto';
export declare class AuthService {
    private prisma;
    constructor(prisma: PrismaService);
    private generateToken;
    register(dto: RegisterDto): Promise<{
        message: string;
        user: {
            id: any;
            email: any;
            name: any;
            role: any;
            isApproved: any;
        };
    }>;
    login(dto: LoginDto): Promise<{
        token: string;
        user: {
            id: any;
            email: any;
            name: any;
            role: any;
            isApproved: any;
        };
    }>;
    deleteUser(userId: string): Promise<{
        message: string;
    }>;
    updateUser(userId: string, data: {
        name?: string;
        isApproved?: boolean;
    }): Promise<{
        message: string;
        user: {
            id: any;
            email: any;
            name: any;
            role: any;
            isApproved: any;
        };
    }>;
    getAllUsers(): Promise<any>;
    getProfile(userId: string): Promise<any>;
}
