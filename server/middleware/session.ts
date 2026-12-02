import crypto from 'node:crypto';
import net from 'node:net';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'chatcgt_sid';

export interface SessionInfo {
  sessionId: string;
  isVerifiedSession: boolean;
}

export function signSessionId(sessionId: string, secret: string): string {
  const signature = crypto
    .createHmac('sha256', secret)
    .update(sessionId)
    .digest('base64url');
  return `${sessionId}.${signature}`;
}

export function verifySignedSessionCookie(
  rawCookie: string | undefined,
  secret: string,
): string | null {
  if (!rawCookie) return null;
  const dotIndex = rawCookie.indexOf('.');
  if (dotIndex <= 0 || dotIndex === rawCookie.length - 1) return null;

  const sessionId = rawCookie.slice(0, dotIndex);
  const providedSig = rawCookie.slice(dotIndex + 1);
  if (!/^[a-zA-Z0-9_-]{12,64}$/.test(sessionId)) return null;

  const expectedToken = signSessionId(sessionId, secret);
  const expectedSig = expectedToken.slice(expectedToken.indexOf('.') + 1);

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;

  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }
  return sessionId;
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;

  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isHttpsRequest(req: Request, trustProxy: boolean, socketIp: string): boolean {
  if (req.secure) return true;
  if (!trustProxy || !isTrustedProxyPeer(socketIp)) return false;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

export function resolveSession(
  req: Request,
  res: Response,
  options: { secret: string; trustProxy: boolean; nodeEnv: string },
): SessionInfo {
  const cookies = parseCookieHeader(req.headers.cookie);
  const verifiedId = verifySignedSessionCookie(cookies[SESSION_COOKIE_NAME], options.secret);

  if (verifiedId) {
    return { sessionId: verifiedId, isVerifiedSession: true };
  }

  const newId = crypto.randomBytes(16).toString('base64url');
  const signed = signSessionId(newId, options.secret);
  const socketIp = normalizeIp(req.socket?.remoteAddress || req.ip || 'unknown');
  const secureFlag =
    options.nodeEnv === 'production' &&
    isHttpsRequest(req, options.trustProxy, socketIp);

  res.cookie(SESSION_COOKIE_NAME, signed, {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureFlag,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  return { sessionId: newId, isVerifiedSession: false };
}

function normalizeIp(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

export function isTrustedProxyIp(ip: string): boolean {
  const normalized = normalizeIp(ip).toLowerCase();
  const family = net.isIP(normalized);
  if (family === 4) {
    const octets = normalized.split('.').map((part) => Number.parseInt(part, 10));
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n))) return false;
    const [a, b] = octets;
    if (a === 127) return true; // loopback 127.0.0.0/8
    if (a === 10) return true; // private 10.0.0.0/8
    if (a === 172 && b >= 16 && b <= 31) return true; // private 172.16.0.0/12
    if (a === 192 && b === 168) return true; // private 192.168.0.0/16
    if (a === 169 && b === 254) return true; // link-local 169.254.0.0/16
    return false;
  }
  if (family === 6) {
    if (normalized === '::1') return true; // loopback
    if (/^fe[89ab][0-9a-f]:/.test(normalized)) return true; // link-local fe80::/10
    if (/^f[cd][0-9a-f]{2}:/.test(normalized)) return true; // unique local fc00::/7
    return false;
  }
  return false;
}

function isTrustedProxyPeer(socketIp: string): boolean {
  return isTrustedProxyIp(socketIp) || (socketIp === 'unknown' && process.env.VERCEL === '1');
}

export function getClientIp(
  req: Request,
  trustProxy: boolean,
  trustCloudflare = false,
): string {
  const socketIp = normalizeIp(req.socket?.remoteAddress || req.ip || 'unknown');

  if (!trustProxy || !isTrustedProxyPeer(socketIp)) {
    return socketIp !== 'unknown' ? socketIp : normalizeIp(req.ip || 'unknown');
  }

  if (trustCloudflare) {
    const cfIp = req.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string') {
      const candidate = normalizeIp(cfIp);
      if (net.isIP(candidate) !== 0) {
        return candidate;
      }
    }
  }

  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    const parts = xff.split(',');
    let fallbackValid: string | null = null;
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      const candidate = normalizeIp(parts[i]);
      if (net.isIP(candidate) === 0) {
        break;
      }
      fallbackValid = candidate;
      if (!isTrustedProxyIp(candidate)) {
        return candidate;
      }
    }
    if (fallbackValid) {
      return fallbackValid;
    }
  }

  const xRealIp = req.headers['x-real-ip'];
  if (typeof xRealIp === 'string') {
    const candidate = normalizeIp(xRealIp);
    if (net.isIP(candidate) !== 0) {
      return candidate;
    }
  }

  return normalizeIp(req.ip || socketIp);
}
