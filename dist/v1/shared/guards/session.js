"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isWebApp = exports.APP_HEADER_VALUE = exports.APP_HEADER = exports.SESSION_COOKIE = void 0;
exports.sessionCookie = sessionCookie;
exports.writeSessionCookie = writeSessionCookie;
exports.adminTokenFrom = adminTokenFrom;
const common_1 = require("@nestjs/common");
exports.SESSION_COOKIE = 'print_auth_token';
exports.APP_HEADER = 'x-requested-with';
exports.APP_HEADER_VALUE = 'smartprint';
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];
const isWebApp = (req) => req?.headers?.[exports.APP_HEADER] === exports.APP_HEADER_VALUE;
exports.isWebApp = isWebApp;
function isHttps(req) {
    const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
    return req?.secure === true || proto === 'https' ||
        String(req?.headers?.origin || '').startsWith('https:') ||
        process.env.COOKIE_SECURE === 'true';
}
function sessionCookie(req, token) {
    return `${exports.SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; ` +
        `Max-Age=${token ? MAX_AGE_SECONDS : 0}; HttpOnly; SameSite=Lax` +
        (isHttps(req) ? '; Secure' : '');
}
function writeSessionCookie(req, res, token) {
    res?.append?.('Set-Cookie', sessionCookie(req, token));
}
function cookieToken(req) {
    for (const part of String(req?.headers?.cookie || '').split(';')) {
        const [name, ...value] = part.trim().split('=');
        if (name === exports.SESSION_COOKIE) {
            try {
                return decodeURIComponent(value.join('='));
            }
            catch {
                return '';
            }
        }
    }
    return '';
}
function adminTokenFrom(req) {
    const auth = String(req?.headers?.authorization || '');
    if (auth.startsWith('Bearer '))
        return { token: auth.slice(7), fromCookie: false };
    const token = cookieToken(req);
    if (!token)
        return null;
    if (!SAFE_METHODS.includes(String(req.method || 'GET').toUpperCase()) && !(0, exports.isWebApp)(req)) {
        throw new common_1.ForbiddenException({
            code: 'CSRF',
            message: 'Request refused: it did not come from the SmartPrint app.',
        });
    }
    return { token, fromCookie: true };
}
//# sourceMappingURL=session.js.map