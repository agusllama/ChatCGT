import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config/env.js';
import { RateLimiter } from './middleware/rateLimiter.js';
import { createChatRouter } from './routes/chat.js';
import { createHealthRouter } from './routes/health.js';
import { createAIProvider, type AIProviderAdapter } from './services/aiProvider.js';
import { logError, logWarn } from './utils/logger.js';

export interface CreateAppOptions {
  config: AppConfig;
  aiProvider?: AIProviderAdapter;
  rateLimiter?: RateLimiter;
  clientDistPath?: string;
}

export function createApp(options: CreateAppOptions): {
  app: express.Express;
  rateLimiter: RateLimiter;
} {
  const { config } = options;
  const app = express();

  if (config.trustProxy) {
    app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  }

  app.disable('x-powered-by');
  app.use(
    helmet({
      hsts: false,
      crossOriginOpenerPolicy: false,
      originAgentCluster: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'"],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );

  app.use(express.json({ limit: '32kb' }));

  const rateLimiter =
    options.rateLimiter ??
    new RateLimiter({
      sessionPerMin: config.rateLimitSessionPerMin,
      sessionPerHour: config.rateLimitSessionPerHour,
      ipPerMin: config.rateLimitIpPerMin,
      ipPerHour: config.rateLimitIpPerHour,
      anonIpPerMin: config.rateLimitAnonIpPerMin,
      anonIpPerHour: config.rateLimitAnonIpPerHour,
      globalPerMin: config.globalRateLimitPerMin,
      globalDailyLimit: config.globalDailyRequestLimit,
    });

  const aiProvider = options.aiProvider ?? createAIProvider(config);

  app.use('/api', createHealthRouter(config));
  app.use(
    '/api',
    createChatRouter({
      config,
      rateLimiter,
      aiProvider,
    }),
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Esa ventanilla no existe en el sindicato.',
      },
    });
  });

  const clientDistPath =
    options.clientDistPath ?? path.resolve(process.cwd(), 'dist', 'client');

  if (fs.existsSync(clientDistPath)) {
    app.use(
      '/assets',
      express.static(path.join(clientDistPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      }),
    );

    app.use(
      express.static(clientDistPath, {
        index: false,
        maxAge: '1h',
      }),
    );

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      if (req.path.startsWith('/assets/')) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  // Catch invalid JSON bodies or oversized payloads cleanly without leaking internals
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const statusErr = err as { status?: number; type?: string };
    if (statusErr?.type === 'entity.parse.failed' || statusErr?.status === 400) {
      logWarn(`HTTP 400 INVALID_JSON path=${req.path}`);
      res.status(400).json({
        error: {
          code: 'INVALID_JSON',
          message: 'El expediente vino con formato inválido.',
        },
      });
      return;
    }
    if (statusErr?.type === 'entity.too.large' || statusErr?.status === 413) {
      logWarn(`HTTP 413 PAYLOAD_TOO_LARGE path=${req.path}`);
      res.status(413).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message:
            'Mandaste una resma entera de papeles. Reducí el tamaño del mensaje.',
        },
      });
      return;
    }

    logError(`Error no controlado path=${req.path}:`, err);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Ocurrió un inconveniente en la sede gremial.',
      },
    });
  });

  return { app, rateLimiter };
}
