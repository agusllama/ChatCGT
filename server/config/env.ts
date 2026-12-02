import crypto from 'node:crypto';
import path from 'node:path';

export type AIProviderType = 'openai-compatible' | 'gemini' | 'mock';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  trustProxy: boolean;
  trustCloudflare: boolean;
  sessionSecret: string;
  aiProvider: AIProviderType;
  aiApiKey: string;
  aiBaseUrl: string;
  aiModel: string;
  aiFallbackProvider?: AIProviderType;
  aiFallbackApiKey: string;
  aiFallbackBaseUrl: string;
  aiFallbackModel: string;
  aiTemperature: number;
  maxOutputTokens: number;
  aiTimeoutMs: number;
  aiPrimaryTimeoutMs?: number;
  promptFilePath: string;
  maxMessageChars: number;
  maxHistoryMessages: number;
  maxHistoryChars: number;
  rateLimitSessionPerMin: number;
  rateLimitSessionPerHour: number;
  rateLimitIpPerMin: number;
  rateLimitIpPerHour: number;
  rateLimitAnonIpPerMin: number;
  rateLimitAnonIpPerHour: number;
  globalRateLimitPerMin: number;
  globalDailyRequestLimit: number;
}

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
}

function parseOptionalPositiveInt(raw: string | undefined): number | undefined {
  if (!raw?.trim()) return undefined;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return undefined;
  }
  return parsed;
}

function parseTemperature(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 2) {
    return fallback;
  }
  return parsed;
}

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  const normalized = raw.trim().toLowerCase();
  return normalized === 'true' || normalized === '1';
}

function parseOptionalProvider(raw: string | undefined): AIProviderType | undefined {
  const normalized = raw?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized === 'gemini' || normalized === 'mock' || normalized === 'openai-compatible') {
    return normalized;
  }
  if (normalized === 'groq') {
    return 'openai-compatible';
  }
  return undefined;
}

function parseProvider(raw: string | undefined): AIProviderType {
  return parseOptionalProvider(raw) ?? 'gemini';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const aiProvider = parseProvider(env.AI_PROVIDER);
  const aiFallbackProvider = parseOptionalProvider(env.AI_FALLBACK_PROVIDER);
  const promptRelativeOrAbs = env.PROMPT_FILE_PATH?.trim() || 'prompts/system-prompt.md';
  const promptFilePath = path.isAbsolute(promptRelativeOrAbs)
    ? promptRelativeOrAbs
    : path.resolve(process.cwd(), promptRelativeOrAbs);

  const defaultModel =
    aiProvider === 'gemini' ? 'gemma-4-31b-it' : 'openai/gpt-oss-120b';
  const defaultFallbackModel =
    (!aiFallbackProvider && aiProvider === 'gemini') || aiFallbackProvider === 'gemini'
      ? 'gemma-4-26b-a4b-it'
      : aiFallbackProvider === 'openai-compatible'
        ? 'openai/gpt-oss-120b'
        : '';

  return {
    port: parsePositiveInt(env.PORT, 3000),
    nodeEnv: env.NODE_ENV?.trim() || 'development',
    trustProxy: parseBoolean(env.TRUST_PROXY, true),
    trustCloudflare: parseBoolean(env.TRUST_CLOUDFLARE, false),
    sessionSecret: env.SESSION_SECRET?.trim() || EPHEMERAL_SECRET,
    aiProvider,
    aiApiKey: env.AI_API_KEY?.trim() || '',
    aiBaseUrl: (env.AI_BASE_URL?.trim() || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
    aiModel: env.AI_MODEL?.trim() || defaultModel,
    aiFallbackProvider,
    aiFallbackApiKey: env.AI_FALLBACK_API_KEY?.trim() || '',
    aiFallbackBaseUrl: (
      env.AI_FALLBACK_BASE_URL?.trim() || 'https://api.groq.com/openai/v1'
    ).replace(/\/+$/, ''),
    aiFallbackModel: env.AI_FALLBACK_MODEL?.trim() || defaultFallbackModel,
    aiTemperature: parseTemperature(env.AI_TEMPERATURE, 0.8),
    maxOutputTokens: parsePositiveInt(env.MAX_OUTPUT_TOKENS, 350),
    aiTimeoutMs: parsePositiveInt(env.AI_TIMEOUT_MS, 30000),
    aiPrimaryTimeoutMs: parseOptionalPositiveInt(env.AI_PRIMARY_TIMEOUT_MS),
    promptFilePath,
    maxMessageChars: parsePositiveInt(env.MAX_MESSAGE_CHARS, 1000),
    maxHistoryMessages: parsePositiveInt(env.MAX_HISTORY_MESSAGES, 6),
    maxHistoryChars: parsePositiveInt(env.MAX_HISTORY_CHARS, 2000),
    rateLimitSessionPerMin: parsePositiveInt(env.RATE_LIMIT_SESSION_PER_MIN, 8),
    rateLimitSessionPerHour: parsePositiveInt(env.RATE_LIMIT_SESSION_PER_HOUR, 45),
    rateLimitIpPerMin: parsePositiveInt(env.RATE_LIMIT_IP_PER_MIN, 35),
    rateLimitIpPerHour: parsePositiveInt(env.RATE_LIMIT_IP_PER_HOUR, 250),
    rateLimitAnonIpPerMin: parsePositiveInt(env.RATE_LIMIT_ANON_IP_PER_MIN, 4),
    rateLimitAnonIpPerHour: parsePositiveInt(env.RATE_LIMIT_ANON_IP_PER_HOUR, 15),
    globalRateLimitPerMin: parsePositiveInt(env.GLOBAL_RATE_LIMIT_PER_MIN, 35),
    globalDailyRequestLimit: parsePositiveInt(env.GLOBAL_DAILY_REQUEST_LIMIT, 800),
  };
}
