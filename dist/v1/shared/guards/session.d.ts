export declare const SESSION_COOKIE = "print_auth_token";
export declare const APP_HEADER = "x-requested-with";
export declare const APP_HEADER_VALUE = "smartprint";
export declare const isWebApp: (req: any) => boolean;
export declare function sessionCookie(req: any, token: string): string;
export declare function writeSessionCookie(req: any, res: any, token: string): void;
export declare function adminTokenFrom(req: any): {
    token: string;
    fromCookie: boolean;
} | null;
