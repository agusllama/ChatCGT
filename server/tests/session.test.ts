import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import {
  getClientIp,
  parseCookieHeader,
  signSessionId,
  verifySignedSessionCookie,
} from '../middleware/session.js';

describe('session security & IP extraction', () => {
  const secret = 'test-secret-super-seguro';

  it('signs and verifies valid session IDs', () => {
    const token = signSessionId('sess_abc123456789', secret);
    expect(verifySignedSessionCookie(token, secret)).toBe('sess_abc123456789');
  });

  it('rejects tampered signatures, wrong secrets, or malformed tokens', () => {
    const token = signSessionId('sess_abc123456789', secret);
    expect(verifySignedSessionCookie(`${token}x`, secret)).toBeNull();
    expect(verifySignedSessionCookie(token, 'other-secret')).toBeNull();
    expect(verifySignedSessionCookie('badtokenwithoutdot', secret)).toBeNull();
    expect(verifySignedSessionCookie('short.sig', secret)).toBeNull();
    expect(verifySignedSessionCookie(undefined, secret)).toBeNull();
  });

  it('parses Cookie header cleanly', () => {
    const parsed = parseCookieHeader('foo=bar; chatcgt_sid=abc.def%3D; empty=');
    expect(parsed.foo).toBe('bar');
    expect(parsed.chatcgt_sid).toBe('abc.def=');
    expect(parsed.empty).toBe('');
  });

  it('extracts client IP safely: prevents spoofing on untrusted peers, leftmost XFF, and ungated CF headers', () => {
    const trustedProxyReq = {
      headers: {
        'cf-connecting-ip': '203.0.113.10',
        'x-forwarded-for': '9.9.9.9, 198.51.100.1, 10.0.0.1',
      },
      ip: '::ffff:127.0.0.1',
      socket: { remoteAddress: '::ffff:127.0.0.1' },
    } as unknown as Request;

    // Without trustCloudflare, ignores cf-connecting-ip and picks rightmost non-proxy XFF hop
    expect(getClientIp(trustedProxyReq, true, false)).toBe('198.51.100.1');
    // With trustCloudflare enabled and trusted proxy peer, uses cf-connecting-ip
    expect(getClientIp(trustedProxyReq, true, true)).toBe('203.0.113.10');
    // With trustProxy disabled, ignores all forwarding headers
    expect(getClientIp(trustedProxyReq, false, true)).toBe('127.0.0.1');

    // Direct public internet client trying to spoof headers even when trustProxy=true
    const directPublicAttackerReq = {
      headers: {
        'cf-connecting-ip': '1.2.3.4',
        'x-forwarded-for': '5.6.7.8',
        'x-real-ip': '9.9.9.9',
      },
      ip: '203.0.113.99',
      socket: { remoteAddress: '203.0.113.99' },
    } as unknown as Request;
    expect(getClientIp(directPublicAttackerReq, true, true)).toBe('203.0.113.99');

    // Private LAN client behind localhost nginx proxy
    const lanViaProxyReq = {
      headers: {
        'x-forwarded-for': ' ::ffff:192.168.1.44 ',
      },
      ip: '127.0.0.1',
      socket: { remoteAddress: '127.0.0.1' },
    } as unknown as Request;
    expect(getClientIp(lanViaProxyReq, true, false)).toBe('192.168.1.44');

    // Vercel serverless runtime with synthetic socket IP trusts XFF only when VERCEL=1
    const unknownSocketReq = {
      headers: { 'x-forwarded-for': '198.51.100.77' },
      socket: {},
    } as unknown as Request;
    const prevVercel = process.env.VERCEL;
    delete process.env.VERCEL;
    expect(getClientIp(unknownSocketReq, true, false)).toBe('unknown');
    process.env.VERCEL = '1';
    expect(getClientIp(unknownSocketReq, true, false)).toBe('198.51.100.77');
    if (prevVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = prevVercel;
    }
  });
});
