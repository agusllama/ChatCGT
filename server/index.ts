import 'dotenv/config';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { formatProviderLabel } from './services/aiProvider.js';
import { logError, logInfo } from './utils/logger.js';

const config = loadConfig();
const { app } = createApp({ config });

const server = app.listen(config.port, '0.0.0.0', () => {
  const hasFallbackProvider = Boolean(config.aiFallbackProvider);
  const fallbackReady =
    config.aiFallbackProvider === 'mock' ||
    Boolean(config.aiFallbackApiKey) ||
    config.aiFallbackProvider === config.aiProvider;
  const hasEmergencyProvider = Boolean(config.aiEmergencyProvider);
  const emergencyReady =
    config.aiEmergencyProvider === 'mock' ||
    Boolean(config.aiEmergencyApiKey) ||
    config.aiEmergencyProvider === config.aiProvider;

  const keyStatus =
    config.aiProvider === 'mock'
      ? 'mock (modo prueba)'
      : hasFallbackProvider
        ? config.aiApiKey
          ? fallbackReady
            ? 'configurada (titular + respaldo)'
            : 'titular configurada (FALTA AI_FALLBACK_API_KEY)'
          : fallbackReady
            ? 'solo respaldo configurado (FALTA AI_API_KEY)'
            : 'FALTA AI_API_KEY'
        : config.aiApiKey
          ? 'configurada'
          : 'FALTA AI_API_KEY';

  const modelLabel = config.aiFallbackProvider
    ? `${config.aiModel}, fallback=${config.aiFallbackProvider}:${config.aiFallbackModel || config.aiModel}`
    : config.aiProvider === 'gemini' &&
        config.aiFallbackModel &&
        config.aiFallbackModel !== config.aiModel
      ? `${config.aiModel}, fallback=${config.aiFallbackModel}`
      : config.aiModel;

  const emergencyLabel = hasEmergencyProvider
    ? ` | emergency=${formatProviderLabel(
        config.aiEmergencyProvider!,
        config.aiEmergencyModel || config.aiModel,
        config.aiEmergencyBaseUrl,
      )} (${emergencyReady ? 'lista' : 'FALTA AI_EMERGENCY_API_KEY'})`
    : '';

  logInfo(
    `Seccional escuchando en http://0.0.0.0:${config.port} | env=${config.nodeEnv} | provider=${config.aiProvider} (${modelLabel}) | key=${keyStatus}${emergencyLabel}`,
  );
});

const shutdown = (signal: string) => {
  logInfo(`Recibida señal ${signal}, levantando la asamblea...`);
  server.close(() => {
    process.exit(0);
  });
  server.closeIdleConnections?.();
  setTimeout(() => {
    server.closeAllConnections?.();
    process.exit(1);
  }, 5000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logError('Unhandled rejection en el servidor:', reason);
});
process.on('uncaughtException', (err) => {
  logError('Uncaught exception en el servidor:', err);
});
