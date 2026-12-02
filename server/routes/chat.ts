import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { AppConfig } from '../config/env.js';
import type { RateLimiter } from '../middleware/rateLimiter.js';
import { getClientIp, resolveSession } from '../middleware/session.js';
import { buildSystemPrompt } from '../prompts/loadSystemPrompt.js';
import {
  AIProviderError,
  type AIProviderAdapter,
  type ResolvedProviderInfo,
} from '../services/aiProvider.js';
import {
  InputValidationError,
  validateAndTrimChatPayload,
} from '../services/historyGuard.js';
import { logError, logInfo, logWarn } from '../utils/logger.js';

export interface ChatRouterDeps {
  config: AppConfig;
  rateLimiter: RateLimiter;
  aiProvider: AIProviderAdapter;
}

export function createChatRouter(deps: ChatRouterDeps): Router {
  const router = Router();
  const { config, rateLimiter, aiProvider } = deps;

  router.post('/chat', async (req: Request, res: Response) => {
    const reqId = crypto.randomBytes(3).toString('hex');
    const startedAt = Date.now();

    const ip = getClientIp(req, config.trustProxy, config.trustCloudflare);
    const session = resolveSession(req, res, {
      secret: config.sessionSecret,
      trustProxy: config.trustProxy,
      nodeEnv: config.nodeEnv,
    });

    let limitResult = rateLimiter.tryAcquire({
      ip,
      sessionId: session.sessionId,
      isVerifiedSession: session.isVerifiedSession,
    });

    if (!limitResult.allowed && limitResult.code === 'CONCURRENT_LIMIT') {
      // Brief grace wait in case a client just aborted a prior stream (Stop / New Chat)
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
      if (res.destroyed) return;
      limitResult = rateLimiter.tryAcquire({
        ip,
        sessionId: session.sessionId,
        isVerifiedSession: session.isVerifiedSession,
      });
    }

    if (!limitResult.allowed) {
      logWarn(
        `RATE_LIMIT status=${limitResult.status} code=${limitResult.code} retryAfter=${limitResult.retryAfterSeconds}s elapsed=${Date.now() - startedAt}ms`,
        reqId,
      );
      res.setHeader('Retry-After', String(limitResult.retryAfterSeconds));
      res.status(limitResult.status).json({
        error: {
          code: limitResult.code,
          message: limitResult.message,
          retryAfterSeconds: limitResult.retryAfterSeconds,
        },
      });
      return;
    }

    const abortController = new AbortController();
    const onResponseClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', onResponseClose);

    try {
      const sanitized = validateAndTrimChatPayload(req.body, {
        maxMessageChars: config.maxMessageChars,
        maxHistoryMessages: config.maxHistoryMessages,
        maxHistoryChars: config.maxHistoryChars,
      });

      logInfo(
        `POST /api/chat start mode=${sanitized.mode} history=${sanitized.messages.length} paro=${sanitized.paroActive}`,
        reqId,
      );

      const systemPrompt = await buildSystemPrompt({
        filePath: config.promptFilePath,
        paroActive: sanitized.paroActive,
      });

      const resolvedState: { info: ResolvedProviderInfo | null } = { info: null };
      const stream = await aiProvider.openStream({
        systemPrompt,
        messages: sanitized.messages,
        temperature: config.aiTemperature,
        maxOutputTokens: config.maxOutputTokens,
        timeoutMs: config.aiTimeoutMs,
        signal: abortController.signal,
        requestId: reqId,
        onResolved: (info) => {
          resolvedState.info = info;
        },
      });
      const ttftMs = Date.now() - startedAt;

      if (abortController.signal.aborted || res.destroyed) {
        if (!abortController.signal.aborted) {
          abortController.abort();
        }
        logWarn(
          `ABORT_BEFORE_STREAM elapsed=${Date.now() - startedAt}ms`,
          reqId,
        );
        return;
      }

      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let emittedChunks = 0;
      const targetLabel = resolvedState.info?.providerLabel ?? aiProvider.name;

      try {
        for await (const chunk of stream) {
          if (abortController.signal.aborted || res.destroyed || res.writableEnded) {
            logWarn(
              `ABORT_MID_STREAM target=${targetLabel} chunks=${emittedChunks} ttft=${ttftMs}ms total=${Date.now() - startedAt}ms`,
              reqId,
            );
            break;
          }
          if (chunk.length > 0) {
            emittedChunks += 1;
            res.write(`data: ${JSON.stringify({ type: 'delta', text: chunk })}\n\n`);
          }
        }

        if (!abortController.signal.aborted && !res.destroyed && !res.writableEnded) {
          const totalMs = Date.now() - startedAt;
          if (emittedChunks === 0) {
            logWarn(
              `EMPTY_UPSTREAM_RESPONSE target=${targetLabel} total=${totalMs}ms`,
              reqId,
            );
            res.write(
              `data: ${JSON.stringify({
                type: 'error',
                code: 'EMPTY_UPSTREAM_RESPONSE',
                message:
                  'El delegado se quedó sin quórum antes de responder. Probá reformular o mandar la consulta de nuevo.',
              })}\n\n`,
            );
          } else {
            const resolvedProvider = resolvedState.info;
            if (resolvedProvider?.viaFallback) {
              const fromSuffix = resolvedProvider.fallbackFrom
                ? ` (fallback desde ${resolvedProvider.fallbackFrom})`
                : ' (fallback)';
              logInfo(
                `OK${fromSuffix} -> ${targetLabel} | ttft=${ttftMs}ms total=${totalMs}ms chunks=${emittedChunks}`,
                reqId,
              );
            } else {
              logInfo(
                `OK -> ${targetLabel} | ttft=${ttftMs}ms total=${totalMs}ms chunks=${emittedChunks}`,
                reqId,
              );
            }
            res.write('data: {"type":"done"}\n\n');
          }
          res.end();
        }
      } catch (streamErr) {
        if (abortController.signal.aborted || res.destroyed || res.writableEnded) {
          logWarn(
            `ABORT_ON_STREAM_ERROR target=${targetLabel} chunks=${emittedChunks} total=${Date.now() - startedAt}ms`,
            reqId,
          );
          return;
        }
        const message =
          streamErr instanceof AIProviderError
            ? streamErr.message
            : 'Se cortó el micrófono en plena asamblea. Intentá generar la respuesta de nuevo.';
        const code =
          streamErr instanceof AIProviderError ? streamErr.code : 'STREAM_INTERRUPTED';

        logWarn(
          `STREAM_ERROR target=${targetLabel} code=${code} chunks=${emittedChunks} total=${Date.now() - startedAt}ms`,
          reqId,
        );
        res.write(`data: ${JSON.stringify({ type: 'error', code, message })}\n\n`);
        res.end();
      }
    } catch (err) {
      const totalMs = Date.now() - startedAt;
      if (abortController.signal.aborted || res.headersSent) {
        logWarn(`ABORT_OR_CLOSED elapsed=${totalMs}ms`, reqId);
        return;
      }

      if (err instanceof InputValidationError) {
        logWarn(
          `VALIDATION_ERROR status=${err.status} code=${err.code} elapsed=${totalMs}ms`,
          reqId,
        );
        res.status(err.status).json({
          error: {
            code: err.code,
            message: err.message,
          },
        });
        return;
      }

      if (err instanceof AIProviderError) {
        logWarn(
          `CHAT_ERROR status=${err.status} code=${err.code} elapsed=${totalMs}ms`,
          reqId,
        );
        if (err.retryAfterSeconds) {
          res.setHeader('Retry-After', String(err.retryAfterSeconds));
        }
        res.status(err.status).json({
          error: {
            code: err.code,
            message: err.message,
            retryAfterSeconds: err.retryAfterSeconds,
          },
        });
        return;
      }

      logError(`INTERNAL_ERROR elapsed=${totalMs}ms`, err, reqId);
      res.status(500).json({
        error: {
          code: 'INTERNAL_ERROR',
          message:
            'Se cayó la mesa de entradas. Probá mandar tu consulta otra vez en unos segundos.',
        },
      });
    } finally {
      res.off('close', onResponseClose);
      limitResult.release();
    }
  });

  return router;
}
