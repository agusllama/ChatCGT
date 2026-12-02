import { Router } from 'express';
import type { AppConfig } from '../config/env.js';
import { CHAT_MODE_OPTIONS } from '../prompts/modes.js';
import { resolveSession } from '../middleware/session.js';

export function createHealthRouter(config: AppConfig): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const hasFallbackConfigured =
      Boolean(config.aiFallbackProvider) &&
      (config.aiFallbackProvider === 'mock' ||
        config.aiFallbackApiKey.length > 0 ||
        (config.aiFallbackProvider === config.aiProvider &&
          config.aiApiKey.length > 0));
    const hasEmergencyConfigured =
      Boolean(config.aiEmergencyProvider) &&
      (config.aiEmergencyProvider === 'mock' ||
        config.aiEmergencyApiKey.length > 0 ||
        (config.aiEmergencyProvider === config.aiProvider &&
          config.aiApiKey.length > 0));
    const configured =
      config.aiProvider === 'mock' ||
      config.aiApiKey.length > 0 ||
      hasFallbackConfigured ||
      hasEmergencyConfigured;
    res.json({
      ok: true,
      status: 'en_asamblea',
      provider: config.aiProvider,
      configured,
      limits: {
        maxMessageChars: config.maxMessageChars,
      },
    });
  });

  router.get('/session', (req, res) => {
    resolveSession(req, res, {
      secret: config.sessionSecret,
      trustProxy: config.trustProxy,
      nodeEnv: config.nodeEnv,
    });

    res.json({
      ok: true,
      maxMessageChars: config.maxMessageChars,
      modes: CHAT_MODE_OPTIONS,
    });
  });

  return router;
}
