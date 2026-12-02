import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../middleware/rateLimiter.js';

describe('RateLimiter anti-abuse rules', () => {
  it('enforces per-session limit while allowing classmates on same shared Wi-Fi IP', () => {
    let now = 1_700_000_000_000;
    const limiter = new RateLimiter({
      sessionPerMin: 2,
      sessionPerHour: 10,
      ipPerMin: 5,
      ipPerHour: 20,
      anonIpPerMin: 1,
      anonIpPerHour: 3,
      globalPerMin: 20,
      globalDailyLimit: 100,
      now: () => now,
    });

    // Student A uses 2/2 per-minute quota
    const a1 = limiter.tryAcquire({ ip: '10.1.1.1', sessionId: 'stuA', isVerifiedSession: true });
    expect(a1.allowed).toBe(true);
    if (a1.allowed) a1.release();

    const a2 = limiter.tryAcquire({ ip: '10.1.1.1', sessionId: 'stuA', isVerifiedSession: true });
    expect(a2.allowed).toBe(true);
    if (a2.allowed) a2.release();

    // Student A 3rd attempt is blocked
    const a3 = limiter.tryAcquire({ ip: '10.1.1.1', sessionId: 'stuA', isVerifiedSession: true });
    expect(a3.allowed).toBe(false);
    if (!a3.allowed) {
      expect(a3.code).toBe('SESSION_RATE_LIMIT_MIN');
      expect(a3.retryAfterSeconds).toBeGreaterThan(0);
    }

    // Student B on the SAME classroom IP can still chat!
    const b1 = limiter.tryAcquire({ ip: '10.1.1.1', sessionId: 'stuB', isVerifiedSession: true });
    expect(b1.allowed).toBe(true);
    if (b1.allowed) b1.release();

    // After 61 seconds, Student A can send again
    now += 61_000;
    const a4 = limiter.tryAcquire({ ip: '10.1.1.1', sessionId: 'stuA', isVerifiedSession: true });
    expect(a4.allowed).toBe(true);
    if (a4.allowed) a4.release();
  });

  it('applies stricter anonymous IP ceiling to cookie-less bots/curl', () => {
    const now = 1_700_000_000_000;
    const limiter = new RateLimiter({
      sessionPerMin: 8,
      sessionPerHour: 40,
      ipPerMin: 30,
      ipPerHour: 200,
      anonIpPerMin: 1,
      anonIpPerHour: 3,
      globalPerMin: 50,
      globalDailyLimit: 500,
      now: () => now,
    });

    const first = limiter.tryAcquire({ ip: '198.51.100.2', sessionId: 'tmp1', isVerifiedSession: false });
    expect(first.allowed).toBe(true);
    if (first.allowed) first.release();

    const second = limiter.tryAcquire({ ip: '198.51.100.2', sessionId: 'tmp2', isVerifiedSession: false });
    expect(second.allowed).toBe(false);
    if (!second.allowed) {
      expect(second.code).toBe('IP_RATE_LIMIT_MIN');
    }
  });

  it('blocks concurrent streams per session and frees cleanly on release (idempotent)', () => {
    const limiter = new RateLimiter({
      sessionPerMin: 10,
      sessionPerHour: 50,
      ipPerMin: 20,
      ipPerHour: 100,
      anonIpPerMin: 4,
      anonIpPerHour: 10,
      globalPerMin: 50,
      globalDailyLimit: 500,
      maxConcurrentPerSession: 1,
    });

    const first = limiter.tryAcquire({ ip: '1.1.1.1', sessionId: 's1', isVerifiedSession: true });
    expect(first.allowed).toBe(true);

    const concurrent = limiter.tryAcquire({ ip: '1.1.1.1', sessionId: 's1', isVerifiedSession: true });
    expect(concurrent.allowed).toBe(false);
    if (!concurrent.allowed) {
      expect(concurrent.code).toBe('CONCURRENT_LIMIT');
    }

    if (first.allowed) {
      first.release();
      first.release(); // idempotent check
    }

    const afterRelease = limiter.tryAcquire({ ip: '1.1.1.1', sessionId: 's1', isVerifiedSession: true });
    expect(afterRelease.allowed).toBe(true);
    if (afterRelease.allowed) afterRelease.release();
  });

  it('enforces global daily cap and resets on UTC day rollover', () => {
    let now = Date.UTC(2026, 5, 10, 23, 59, 0);
    const limiter = new RateLimiter({
      sessionPerMin: 20,
      sessionPerHour: 50,
      ipPerMin: 20,
      ipPerHour: 50,
      anonIpPerMin: 20,
      anonIpPerHour: 50,
      globalPerMin: 20,
      globalDailyLimit: 2,
      now: () => now,
    });

    const r1 = limiter.tryAcquire({ ip: '1.1.1.1', sessionId: 's1', isVerifiedSession: true });
    if (r1.allowed) r1.release();
    const r2 = limiter.tryAcquire({ ip: '2.2.2.2', sessionId: 's2', isVerifiedSession: true });
    if (r2.allowed) r2.release();

    const r3 = limiter.tryAcquire({ ip: '3.3.3.3', sessionId: 's3', isVerifiedSession: true });
    expect(r3.allowed).toBe(false);
    if (!r3.allowed) {
      expect(r3.code).toBe('GLOBAL_DAILY_LIMIT');
    }

    // Advance past UTC midnight
    now = Date.UTC(2026, 5, 11, 0, 0, 5);
    const r4 = limiter.tryAcquire({ ip: '3.3.3.3', sessionId: 's3', isVerifiedSession: true });
    expect(r4.allowed).toBe(true);
    if (r4.allowed) r4.release();
  });
});
