export interface RateLimiterOptions {
  sessionPerMin: number;
  sessionPerHour: number;
  ipPerMin: number;
  ipPerHour: number;
  anonIpPerMin: number;
  anonIpPerHour: number;
  globalPerMin: number;
  globalDailyLimit: number;
  maxConcurrentPerSession?: number;
  maxConcurrentPerIp?: number;
  now?: () => number;
}

export type RateLimitResult =
  | {
      allowed: true;
      release: () => void;
    }
  | {
      allowed: false;
      status: 429;
      code: string;
      retryAfterSeconds: number;
      message: string;
    };

const ONE_MIN_MS = 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

export class RateLimiter {
  private readonly opts: Required<RateLimiterOptions>;
  private readonly buckets = new Map<string, number[]>();
  private readonly activeConcurrency = new Map<string, number>();
  private globalDailyDay = '';
  private globalDailyCount = 0;
  private checksSincePrune = 0;

  constructor(options: RateLimiterOptions) {
    this.opts = {
      maxConcurrentPerSession: 1,
      maxConcurrentPerIp: 6,
      now: () => Date.now(),
      ...options,
    };
  }

  private utcDayKey(ts: number): string {
    return new Date(ts).toISOString().slice(0, 10);
  }

  private secondsUntilNextUtcDay(ts: number): number {
    const date = new Date(ts);
    const nextMidnight = Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() + 1,
      0,
      0,
      0,
      0,
    );
    return Math.max(1, Math.ceil((nextMidnight - ts) / 1000));
  }

  private getWindowTimestamps(key: string, windowMs: number, now: number): number[] {
    const raw = this.buckets.get(key);
    if (!raw || raw.length === 0) return [];
    const cutoff = now - windowMs;
    const filtered = raw.filter((ts) => ts > cutoff);
    if (filtered.length === 0) {
      this.buckets.delete(key);
    } else if (filtered.length !== raw.length) {
      this.buckets.set(key, filtered);
    }
    return filtered;
  }

  private checkWindow(
    key: string,
    limit: number,
    windowMs: number,
    now: number,
  ): { ok: true } | { ok: false; retryAfterSeconds: number } {
    const hits = this.getWindowTimestamps(key, windowMs, now);
    if (hits.length < limit) {
      return { ok: true };
    }
    const oldest = hits[0];
    const retryMs = Math.max(1000, oldest + windowMs - now);
    return {
      ok: false,
      retryAfterSeconds: Math.ceil(retryMs / 1000),
    };
  }

  private recordHit(key: string, windowMs: number, now: number): void {
    const hits = this.getWindowTimestamps(key, windowMs, now);
    hits.push(now);
    this.buckets.set(key, hits);
  }

  private incrementConcurrency(key: string): void {
    this.activeConcurrency.set(key, (this.activeConcurrency.get(key) ?? 0) + 1);
  }

  private decrementConcurrency(key: string): void {
    const next = (this.activeConcurrency.get(key) ?? 0) - 1;
    if (next <= 0) {
      this.activeConcurrency.delete(key);
    } else {
      this.activeConcurrency.set(key, next);
    }
  }

  public prune(now = this.opts.now()): void {
    const cutoff = now - ONE_HOUR_MS;
    for (const [key, timestamps] of this.buckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, fresh);
      }
    }
  }

  public tryAcquire(params: {
    ip: string;
    sessionId: string;
    isVerifiedSession: boolean;
  }): RateLimitResult {
    const now = this.opts.now();
    this.checksSincePrune += 1;
    if (this.checksSincePrune >= 200) {
      this.checksSincePrune = 0;
      this.prune(now);
    }

    const dayKey = this.utcDayKey(now);
    if (this.globalDailyDay !== dayKey) {
      this.globalDailyDay = dayKey;
      this.globalDailyCount = 0;
    }

    const sessionConcurrencyKey = `conc:sess:${params.sessionId}`;
    const ipConcurrencyKey = `conc:ip:${params.ip}`;

    if (
      params.isVerifiedSession &&
      (this.activeConcurrency.get(sessionConcurrencyKey) ?? 0) >=
        this.opts.maxConcurrentPerSession
    ) {
      return {
        allowed: false,
        status: 429,
        code: 'CONCURRENT_LIMIT',
        retryAfterSeconds: 3,
        message:
          'Pará un toque, compañero: ya tenés una consulta abierta en ventanilla. Esperá que termine o frenala con el botón Stop.',
      };
    }

    if (
      (this.activeConcurrency.get(ipConcurrencyKey) ?? 0) >= this.opts.maxConcurrentPerIp
    ) {
      return {
        allowed: false,
        status: 429,
        code: 'IP_CONCURRENT_LIMIT',
        retryAfterSeconds: 5,
        message:
          'Hay demasiados trámites simultáneos desde esta misma red. La seccional está en cuarto intermedio unos segundos.',
      };
    }

    if (this.globalDailyCount >= this.opts.globalDailyLimit) {
      return {
        allowed: false,
        status: 429,
        code: 'GLOBAL_DAILY_LIMIT',
        retryAfterSeconds: this.secondsUntilNextUtcDay(now),
        message:
          'Se agotó el presupuesto de la obra social por hoy. La CGT declara asueto gremial hasta mañana.',
      };
    }

    const globalMin = this.checkWindow('global:min', this.opts.globalPerMin, ONE_MIN_MS, now);
    if (!globalMin.ok) {
      return {
        allowed: false,
        status: 429,
        code: 'GLOBAL_RATE_LIMIT',
        retryAfterSeconds: globalMin.retryAfterSeconds,
        message: `Hay fila larga en la sede central. Esperá ${globalMin.retryAfterSeconds}s mientras repartimos los choripanes y probá de nuevo.`,
      };
    }

    const ipMinKey = params.isVerifiedSession ? `ip:min:${params.ip}` : `anon:min:${params.ip}`;
    const ipHourKey = params.isVerifiedSession ? `ip:hr:${params.ip}` : `anon:hr:${params.ip}`;
    const ipMinLimit = params.isVerifiedSession
      ? this.opts.ipPerMin
      : this.opts.anonIpPerMin;
    const ipHourLimit = params.isVerifiedSession
      ? this.opts.ipPerHour
      : this.opts.anonIpPerHour;

    const ipMinCheck = this.checkWindow(ipMinKey, ipMinLimit, ONE_MIN_MS, now);
    if (!ipMinCheck.ok) {
      return {
        allowed: false,
        status: 429,
        code: 'IP_RATE_LIMIT_MIN',
        retryAfterSeconds: ipMinCheck.retryAfterSeconds,
        message: `¡Paro preventivo en tu red! Demasiados reclamos por minuto. Esperá ${ipMinCheck.retryAfterSeconds}s mientras tomamos unos mates.`,
      };
    }

    const ipHourCheck = this.checkWindow(ipHourKey, ipHourLimit, ONE_HOUR_MS, now);
    if (!ipHourCheck.ok) {
      return {
        allowed: false,
        status: 429,
        code: 'IP_RATE_LIMIT_HOUR',
        retryAfterSeconds: ipHourCheck.retryAfterSeconds,
        message:
          'La mesa de entradas de tu red alcanzó el tope horario del Convenio Colectivo. Probá más tarde.',
      };
    }

    if (params.isVerifiedSession) {
      const sessMinCheck = this.checkWindow(
        `sess:min:${params.sessionId}`,
        this.opts.sessionPerMin,
        ONE_MIN_MS,
        now,
      );
      if (!sessMinCheck.ok) {
        return {
          allowed: false,
          status: 429,
          code: 'SESSION_RATE_LIMIT_MIN',
          retryAfterSeconds: sessMinCheck.retryAfterSeconds,
          message: `¡Basta de apurar al delegado, che! Esperá ${sessMinCheck.retryAfterSeconds}s antes de mandar otro expediente.`,
        };
      }

      const sessHourCheck = this.checkWindow(
        `sess:hr:${params.sessionId}`,
        this.opts.sessionPerHour,
        ONE_HOUR_MS,
        now,
      );
      if (!sessHourCheck.ok) {
        return {
          allowed: false,
          status: 429,
          code: 'SESSION_RATE_LIMIT_HOUR',
          retryAfterSeconds: sessHourCheck.retryAfterSeconds,
          message:
            'Ya agotaste tus horas extras por esta hora, compañero. Tomate licencia gremial un rato y volvé después.',
        };
      }
    }

    // All checks passed: record hits and acquire concurrency slots
    this.globalDailyCount += 1;
    this.recordHit('global:min', ONE_MIN_MS, now);
    this.recordHit(ipMinKey, ONE_MIN_MS, now);
    this.recordHit(ipHourKey, ONE_HOUR_MS, now);

    if (params.isVerifiedSession) {
      this.recordHit(`sess:min:${params.sessionId}`, ONE_MIN_MS, now);
      this.recordHit(`sess:hr:${params.sessionId}`, ONE_HOUR_MS, now);
      this.incrementConcurrency(sessionConcurrencyKey);
    }
    this.incrementConcurrency(ipConcurrencyKey);

    let released = false;
    return {
      allowed: true,
      release: () => {
        if (released) return;
        released = true;
        if (params.isVerifiedSession) {
          this.decrementConcurrency(sessionConcurrencyKey);
        }
        this.decrementConcurrency(ipConcurrencyKey);
      },
    };
  }
}
