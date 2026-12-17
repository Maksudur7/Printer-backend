import { AuthService } from './auth.service';
import { RegisterDto, LoginDto } from './dto/auth.dto';
export declare class AuthController {
    private readonly authService;
    constructor(authService: AuthService);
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
    getMe(req: any): Promise<any>;
    getAll(): Promise<any>;
    getAllUsers(): Promise<any>;
    deleteUser(id: string): Promise<{
        message: string;
    }>;
    updateUser(id: string, body: {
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
}
