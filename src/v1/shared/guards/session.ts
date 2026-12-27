/**
 * Admin sign-in cookie. HttpOnly, so page scripts cannot read the token.
 * A browser sends cookies by itself, so a cookie-signed change must also
 * carry a header that another site cannot add (CSRF protection).
 */
import { ForbiddenException } from '@nestjs/common';

export const SESSION_COOKIE = 'print_auth_token';
/** Sent by our web app on admin pages. */
export const APP_HEADER = 'x-requested-with';
export const APP_HEADER_VALUE = 'smartprint';

const MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // the token's own lifetime
const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

export const isWebApp = (req: any): boolean =>
  req?.headers?.[APP_HEADER] === APP_HEADER_VALUE;

function isHttps(req: any): boolean {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  return req?.secure === true || proto === 'https' ||
    String(req?.headers?.origin || '').startsWith('https:') ||
    process.env.COOKIE_SECURE === 'true';
}

/** Set-Cookie value; an empty token removes the cookie. */
export function sessionCookie(req: any, token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; ` +
    `Max-Age=${token ? MAX_AGE_SECONDS : 0}; HttpOnly; SameSite=Lax` +
    (isHttps(req) ? '; Secure' : '');
}

export function writeSessionCookie(req: any, res: any, token: string): void {
  res?.append?.('Set-Cookie', sessionCookie(req, token));
}

function cookieToken(req: any): string {
  for (const part of String(req?.headers?.cookie || '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === SESSION_COOKIE) {
      try { return decodeURIComponent(value.join('=')); } catch { return ''; }
    }
  }
  return '';
}

/** The token a request signs in with: Bearer header first, else cookie. */
export function adminTokenFrom(req: any): { token: string; fromCookie: boolean } | null {
  const auth = String(req?.headers?.authorization || '');
  if (auth.startsWith('Bearer ')) return { token: auth.slice(7), fromCookie: false };
  const token = cookieToken(req);
  if (!token) return null;
  if (!SAFE_METHODS.includes(String(req.method || 'GET').toUpperCase()) && !isWebApp(req)) {
    throw new ForbiddenException({
      code: 'CSRF',
      message: 'Request refused: it did not come from the SmartPrint app.',
    });
  }
  return { token, fromCookie: true };
}
