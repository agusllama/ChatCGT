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
  aiEmergencyProvider?: AIProviderType;
  aiEmergencyApiKey: string;
  aiEmergencyBaseUrl: string;
  aiEmergencyModel: string;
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
  if (normalized === 'groq' || normalized === 'mistral' || normalized === 'nvidia') {
    return 'openai-compatible';
  }
  return undefined;
}

type OpenAICompatibleVendor = 'groq' | 'mistral' | 'nvidia';

function inferOpenAICompatibleVendor(
  rawProvider: string | undefined,
  apiKey: string,
  model: string | undefined,
): OpenAICompatibleVendor {
  const normalizedProvider = rawProvider?.trim().toLowerCase();
  if (normalizedProvider === 'mistral') return 'mistral';
  if (normalizedProvider === 'nvidia') return 'nvidia';
  if (normalizedProvider === 'groq') return 'groq';

  if (apiKey.startsWith('mstrl_')) return 'mistral';
  if (apiKey.startsWith('nvapi-')) return 'nvidia';
  if (apiKey.startsWith('gsk_')) return 'groq';

  const trimmedModel = model?.trim() ?? '';
  if (/^(?:mistral|ministral|magistral|codestral)/i.test(trimmedModel)) {
    return 'mistral';
  }
  if (/^(?:nvidia|deepseek-ai|mistralai|z-ai|minimaxai|moonshotai|stepfun-ai|poolside)\//i.test(trimmedModel)) {
    return 'nvidia';
  }
  return 'groq';
}

const VENDOR_DEFAULT_BASE_URL: Record<OpenAICompatibleVendor, string> = {
  groq: 'https://api.groq.com/openai/v1',
  mistral: 'https://api.mistral.ai/v1',
  nvidia: 'https://integrate.api.nvidia.com/v1',
};

function resolveOpenAICompatibleBaseUrl(
  rawUrl: string | undefined,
  rawProvider: string | undefined,
  apiKey: string,
  model: string | undefined,
): string {
  const explicit = rawUrl?.trim();
  if (explicit) {
    return explicit.replace(/\/+$/, '');
  }
  return VENDOR_DEFAULT_BASE_URL[inferOpenAICompatibleVendor(rawProvider, apiKey, model)];
}

function resolveDefaultOpenAICompatibleModel(
  baseUrl: string,
  role: 'primary' | 'fallback' | 'emergency',
): string {
  const lower = baseUrl.toLowerCase();
  if (lower.includes('api.mistral.ai')) {
    return 'mistral-small-latest';
  }
  if (lower.includes('integrate.api.nvidia.com')) {
    return role === 'fallback'
      ? 'nvidia/nemotron-3.5-lightning-30b-a3b'
      : 'nvidia/nemotron-3-ultra-550b-a55b';
  }
  return 'openai/gpt-oss-120b';
}

function parseProvider(raw: string | undefined): AIProviderType {
  return parseOptionalProvider(raw) ?? 'gemini';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const aiProvider = parseProvider(env.AI_PROVIDER);
  const aiApiKey = env.AI_API_KEY?.trim() || '';
  const aiFallbackProvider = parseOptionalProvider(env.AI_FALLBACK_PROVIDER);
  const aiFallbackApiKey = env.AI_FALLBACK_API_KEY?.trim() || '';
  const aiEmergencyApiKey = env.AI_EMERGENCY_API_KEY?.trim() || '';
  const aiEmergencyProvider =
    parseOptionalProvider(env.AI_EMERGENCY_PROVIDER) ??
    (aiEmergencyApiKey
      ? aiEmergencyApiKey.startsWith('AIza') || aiEmergencyApiKey.startsWith('AQ.')
        ? 'gemini'
        : 'openai-compatible'
      : undefined);
  const promptRelativeOrAbs = env.PROMPT_FILE_PATH?.trim() || 'prompts/system-prompt.md';
  const promptFilePath = path.isAbsolute(promptRelativeOrAbs)
    ? promptRelativeOrAbs
    : path.resolve(process.cwd(), promptRelativeOrAbs);

  const aiBaseUrl = resolveOpenAICompatibleBaseUrl(
    env.AI_BASE_URL,
    env.AI_PROVIDER,
    aiApiKey,
    env.AI_MODEL,
  );
  const aiFallbackBaseUrl = resolveOpenAICompatibleBaseUrl(
    env.AI_FALLBACK_BASE_URL,
    env.AI_FALLBACK_PROVIDER,
    aiFallbackApiKey || (aiFallbackProvider === aiProvider ? aiApiKey : ''),
    env.AI_FALLBACK_MODEL,
  );
  const aiEmergencyBaseUrl = resolveOpenAICompatibleBaseUrl(
    env.AI_EMERGENCY_BASE_URL,
    env.AI_EMERGENCY_PROVIDER,
    aiEmergencyApiKey,
    env.AI_EMERGENCY_MODEL,
  );

  const defaultModel =
    aiProvider === 'gemini'
      ? 'gemma-4-31b-it'
      : resolveDefaultOpenAICompatibleModel(aiBaseUrl, 'primary');
  const defaultFallbackModel =
    (!aiFallbackProvider && aiProvider === 'gemini') || aiFallbackProvider === 'gemini'
      ? 'gemma-4-26b-a4b-it'
      : aiFallbackProvider === 'openai-compatible'
        ? resolveDefaultOpenAICompatibleModel(aiFallbackBaseUrl, 'fallback')
        : '';
  const defaultEmergencyModel =
    aiEmergencyProvider === 'gemini'
      ? 'gemini-3.5-flash-lite'
      : aiEmergencyProvider === 'openai-compatible'
        ? resolveDefaultOpenAICompatibleModel(aiEmergencyBaseUrl, 'emergency')
        : '';

  return {
    port: parsePositiveInt(env.PORT, 3000),
    nodeEnv: env.NODE_ENV?.trim() || 'development',
    trustProxy: parseBoolean(env.TRUST_PROXY, true),
    trustCloudflare: parseBoolean(env.TRUST_CLOUDFLARE, false),
    sessionSecret: env.SESSION_SECRET?.trim() || EPHEMERAL_SECRET,
    aiProvider,
    aiApiKey,
    aiBaseUrl,
    aiModel: env.AI_MODEL?.trim() || defaultModel,
    aiFallbackProvider,
    aiFallbackApiKey,
    aiFallbackBaseUrl,
    aiFallbackModel: env.AI_FALLBACK_MODEL?.trim() || defaultFallbackModel,
    aiEmergencyProvider,
    aiEmergencyApiKey,
    aiEmergencyBaseUrl,
    aiEmergencyModel: env.AI_EMERGENCY_MODEL?.trim() || defaultEmergencyModel,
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
