import type { AppConfig } from '../config/env.js';
import { logWarn } from '../utils/logger.js';
import type { ChatMessage } from './historyGuard.js';

export interface ResolvedProviderInfo {
  providerLabel: string;
  viaFallback: boolean;
  fallbackFrom?: string;
}

export interface StreamChatParams {
  systemPrompt: string;
  messages: ChatMessage[];
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
  signal: AbortSignal;
  requestId?: string;
  onResolved?: (info: ResolvedProviderInfo) => void;
}

export interface AIProviderAdapter {
  readonly name: string;
  openStream(params: StreamChatParams): Promise<AsyncIterable<string>>;
}

export class AIProviderError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly retryAfterSeconds?: number;
  public readonly upstreamStatus?: number;

  constructor(options: {
    status: number;
    code: string;
    message: string;
    retryAfterSeconds?: number;
    upstreamStatus?: number;
  }) {
    super(options.message);
    this.name = 'AIProviderError';
    this.status = options.status;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.upstreamStatus = options.upstreamStatus;
  }
}

function createLinkedController(
  externalSignal: AbortSignal,
  timeoutMs: number,
): {
  controller: AbortController;
  isTimedOut: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal.reason);
  };

  if (externalSignal.aborted) {
    controller.abort(externalSignal.reason);
  } else {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('AI_TIMEOUT'));
  }, timeoutMs);
  timer.unref?.();

  return {
    controller,
    isTimedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal.removeEventListener('abort', onExternalAbort);
    },
  };
}

function redactSecret(text: string, secret: string): string {
  if (!secret) return text;
  return text.split(secret).join('[REDACTED]');
}

async function readSanitizedResponseText(
  response: Response,
  apiKey: string,
): Promise<{ rawText: string; detail: string }> {
  let rawText = '';
  try {
    rawText = await response.text();
  } catch {
    return { rawText: '', detail: '(sin detalle legible)' };
  }
  const trimmed = rawText.replace(/\s+/g, ' ').trim().slice(0, 260);
  return {
    rawText,
    detail: redactSecret(trimmed, apiKey) || '(sin detalle)',
  };
}

async function logUpstreamFailure(
  provider: string,
  response: Response,
  apiKey: string,
  elapsedMs?: number,
  requestId?: string,
): Promise<string> {
  const { rawText, detail } = await readSanitizedResponseText(response, apiKey);
  const elapsedPart = elapsedMs !== undefined ? ` elapsed=${elapsedMs}ms` : '';
  logWarn(
    `Error upstream (${provider}) status=${response.status}${elapsedPart}: ${detail}`,
    requestId,
  );
  return rawText;
}

function toGeminiContents(messages: ChatMessage[]): Array<{
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}> {
  const contents: Array<{
    role: 'user' | 'model';
    parts: Array<{ text: string }>;
  }> = [];

  for (const msg of messages) {
    const role = msg.role === 'assistant' ? 'model' : 'user';
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text = `${prev.parts[0].text}\n\n${msg.content}`;
    } else {
      contents.push({
        role,
        parts: [{ text: msg.content }],
      });
    }
  }
  return contents;
}

function mapUpstreamStatusToError(status: number, retryAfterHeader: string | null): AIProviderError {
  const parsedRetry = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : NaN;
  const retryAfterSeconds =
    Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : undefined;

  if (status === 429) {
    return new AIProviderError({
      status: 429,
      code: 'UPSTREAM_RATE_LIMIT',
      retryAfterSeconds: retryAfterSeconds ?? 15,
      upstreamStatus: status,
      message:
        'La central sindical de IA entró en cuarto intermedio por exceso de consultas gratuitas. Probá de nuevo en unos segundos.',
    });
  }

  if (status === 401 || status === 402 || status === 403) {
    return new AIProviderError({
      status: 503,
      code: 'UPSTREAM_AUTH_ERROR',
      upstreamStatus: status,
      message:
        'El secretario de sistemas todavía no habilitó las credenciales gremiales del proveedor de IA.',
    });
  }

  return new AIProviderError({
    status: 502,
    code: 'UPSTREAM_ERROR',
    upstreamStatus: status,
    message:
      'El delegado gremial se quedó sin señal en plena asamblea. Mandá tu consulta de nuevo en un momento.',
  });
}

async function* iterateSseDataLines(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let completed = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        completed = true;
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.replace(/\r$/, '');
        if (line.startsWith('data:')) {
          yield line.slice(5).trim();
        }
      }
    }

    const tail = decoder.decode();
    if (tail) {
      buffer += tail;
    }
    if (buffer.trim()) {
      const line = buffer.replace(/\r$/, '');
      if (line.startsWith('data:')) {
        yield line.slice(5).trim();
      }
    }
  } finally {
    if (!completed) {
      await reader.cancel().catch(() => {});
    }
    reader.releaseLock();
  }
}

export function isReasoningOpenAIModel(model: string): boolean {
  return /\bgpt-oss\b/i.test(model) || /^o[134](?:-|$)/i.test(model.trim());
}

export function isNvidiaThinkingToggleModel(baseUrl: string, model: string): boolean {
  return (
    baseUrl.toLowerCase().includes('integrate.api.nvidia.com') &&
    /^nvidia\/nemotron-3/i.test(model.trim())
  );
}

export function formatProviderLabel(
  provider: AppConfig['aiProvider'] | string,
  model: string,
  baseUrl = '',
): string {
  if (provider === 'openai-compatible') {
    const normalizedUrl = baseUrl.toLowerCase();
    if (normalizedUrl.includes('api.groq.com')) {
      return `groq:${model}`;
    }
    if (normalizedUrl.includes('api.mistral.ai')) {
      return `mistral:${model}`;
    }
    if (normalizedUrl.includes('integrate.api.nvidia.com')) {
      return `nvidia:${model}`;
    }
  }
  return `${provider}:${model}`;
}

export class OpenAICompatibleProvider implements AIProviderAdapter {
  public readonly name = 'openai-compatible';

  constructor(
    private readonly options: {
      apiKey: string;
      baseUrl: string;
      model: string;
      fetchImpl?: typeof fetch;
    },
  ) {}

  async openStream(params: StreamChatParams): Promise<AsyncIterable<string>> {
    if (!this.options.apiKey) {
      throw new AIProviderError({
        status: 503,
        code: 'MISSING_API_KEY',
        message:
          'Falta configurar AI_API_KEY en el servidor. Cargá tu key gratuita (por ej. de Groq) en .env o Portainer.',
      });
    }

    const fetchFn = this.options.fetchImpl ?? fetch;
    const { controller, isTimedOut, cleanup } = createLinkedController(
      params.signal,
      params.timeoutMs,
    );

    const endpoint = `${this.options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.options.apiKey}`,
    };

    if (this.options.baseUrl.includes('openrouter.ai')) {
      headers['HTTP-Referer'] = 'https://chatcgt.local';
      headers['X-Title'] = 'Chat CGT';
    }

    const requestBody: Record<string, unknown> = {
      model: this.options.model,
      stream: true,
      temperature: params.temperature,
      messages: [
        { role: 'system', content: params.systemPrompt },
        ...params.messages,
      ],
    };

    if (isReasoningOpenAIModel(this.options.model)) {
      requestBody.max_completion_tokens = Math.max(params.maxOutputTokens, 700);
      requestBody.reasoning_effort = 'low';
    } else {
      requestBody.max_tokens = params.maxOutputTokens;
    }

    if (isNvidiaThinkingToggleModel(this.options.baseUrl, this.options.model)) {
      requestBody.chat_template_kwargs = { enable_thinking: false };
    }

    const startedAt = Date.now();
    let response: Response;
    try {
      response = await fetchFn(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify(requestBody),
      });
    } catch (err) {
      cleanup();
      const elapsedMs = Date.now() - startedAt;
      if (isTimedOut()) {
        logWarn(
          `Timeout upstream (${formatProviderLabel(this.name, this.options.model, this.options.baseUrl)}) elapsed=${elapsedMs}ms`,
          params.requestId,
        );
        throw new AIProviderError({
          status: 504,
          code: 'UPSTREAM_TIMEOUT',
          message:
            'El delegado tardó demasiado en conseguir quórum. Probá mandando una consulta más corta.',
        });
      }
      if (params.signal.aborted) {
        throw err;
      }
      logWarn(
        `Error de red upstream (${formatProviderLabel(this.name, this.options.model, this.options.baseUrl)}) elapsed=${elapsedMs}ms`,
        params.requestId,
      );
      throw new AIProviderError({
        status: 502,
        code: 'UPSTREAM_NETWORK_ERROR',
        message:
          'No nos pudimos comunicar con la mesa central de IA. Reintentá en unos segundos.',
      });
    }

    if (!response.ok || !response.body) {
      cleanup();
      await logUpstreamFailure(
        formatProviderLabel(this.name, this.options.model, this.options.baseUrl),
        response,
        this.options.apiKey,
        Date.now() - startedAt,
        params.requestId,
      );
      throw mapUpstreamStatusToError(
        response.status,
        response.headers.get('retry-after'),
      );
    }

    const modelName = this.options.model;
    const providerLabel = formatProviderLabel(
      this.name,
      modelName,
      this.options.baseUrl,
    );
    const body = response.body;
    const apiKey = this.options.apiKey;
    const rawStream: AsyncIterable<string> = {
      async *[Symbol.asyncIterator]() {
        try {
          for await (const payload of iterateSseDataLines(body)) {
            if (!payload || payload === '[DONE]') {
              if (payload === '[DONE]') break;
              continue;
            }
            let parsed: {
              error?: { message?: string };
              choices?: Array<{ delta?: { content?: string | null } }>;
            };
            try {
              parsed = JSON.parse(payload);
            } catch {
              continue;
            }
            if (parsed.error) {
              const safeMsg = redactSecret(
                String(parsed.error.message ?? 'unknown').slice(0, 160),
                apiKey,
              );
              logWarn(
                `Stream error (${providerLabel}): ${safeMsg}`,
                params.requestId,
              );
              throw new AIProviderError({
                status: 502,
                code: 'UPSTREAM_STREAM_ERROR',
                message:
                  'Se cortó el micrófono en plena asamblea. Intentá generar la respuesta otra vez.',
              });
            }
            // Emit strictly visible delta.content; never emit delta.reasoning
            const delta = parsed.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              yield delta;
            }
          }
        } catch (err) {
          if (isTimedOut()) {
            throw new AIProviderError({
              status: 504,
              code: 'UPSTREAM_TIMEOUT',
              message:
                'Se venció el tiempo de la asamblea antes de terminar la respuesta.',
            });
          }
          throw err;
        } finally {
          cleanup();
        }
      },
    };

    const primed = await primeStreamWithCleanup(rawStream, params.signal, cleanup);
    params.onResolved?.({
      providerLabel: formatProviderLabel(
        this.name,
        this.options.model,
        this.options.baseUrl,
      ),
      viaFallback: false,
    });
    return primed;
  }
}

const GEMINI_BLOCKED_FINISH_REASONS = new Set([
  'SAFETY',
  'RECITATION',
  'PROHIBITED_CONTENT',
  'BLOCKLIST',
  'SPII',
  'IMAGE_SAFETY',
  'IMAGE_PROHIBITED_CONTENT',
  'IMAGE_RECITATION',
  'LANGUAGE',
  'MODEL_ARMOR',
]);

export function normalizeGeminiModelName(model: string): string {
  return model.trim().replace(/^models\//i, '');
}

export function getGeminiThinkingConfig(
  model: string,
): Record<string, unknown> | undefined {
  const normalized = normalizeGeminiModelName(model).toLowerCase();
  if (!normalized) return undefined;

  // Gemma 4 models enable thinking by default and reject thinkingBudget and LOW;
  // MINIMAL turns off silent thinking so we don't burn the 16K TPM quota.
  if (/^gemma-4/i.test(normalized)) {
    return { thinkingLevel: 'MINIMAL' };
  }

  // Gemini 2.5 Flash family uses legacy thinkingBudget: 0 (invalid on Gemini 3.x)
  if (/^gemini-2\.5-flash(-lite)?(-preview.*|-latest)?$/i.test(normalized)) {
    return { thinkingBudget: 0 };
  }

  // Gemini 3.x flash-lite and earlier 3.x flash variants support MINIMAL thinkingLevel
  if (
    /^gemini-3(\.\d+)?-flash-lite/i.test(normalized) ||
    /^gemini-3(?:\.0)?-flash(?:-preview.*)?$/i.test(normalized) ||
    /^gemini-3\.6-flash/i.test(normalized)
  ) {
    return { thinkingLevel: 'MINIMAL' };
  }

  // Gemini 3.8 Flash, Pro variants, and Gemini 4+ reject MINIMAL with 400 INVALID_ARGUMENT;
  // use LOW as the lowest supported thinking floor without mixing thinkingBudget.
  if (/^gemini-([3-9]|\d{2,})/i.test(normalized)) {
    return { thinkingLevel: 'LOW' };
  }

  return undefined;
}

interface GeminiSseChunk {
  error?: { message?: string; code?: number; status?: string };
  promptFeedback?: {
    blockReason?: string;
  };
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
}

interface GeminiHttpErrorPayload {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: Array<{ reason?: string }>;
  };
  promptFeedback?: {
    blockReason?: string;
  };
}

function mapGeminiHttpFailure(
  status: number,
  retryAfterHeader: string | null,
  rawBody: string,
): AIProviderError {
  if (rawBody) {
    try {
      const parsed = JSON.parse(rawBody) as GeminiHttpErrorPayload;
      const blockReason = parsed.promptFeedback?.blockReason;
      if (blockReason && blockReason !== 'BLOCK_REASON_UNSPECIFIED') {
        return new AIProviderError({
          status: 422,
          code: 'UPSTREAM_CONTENT_BLOCKED',
          message:
            'Eso no pasa por la Comisión de Ética Gremial, compañero. Probá reformular la consulta dentro del Convenio Colectivo.',
        });
      }

      const errMsg = parsed.error?.message ?? '';
      const hasInvalidKeyDetail = Boolean(
        parsed.error?.details?.some(
          (d) =>
            d.reason === 'API_KEY_INVALID' ||
            d.reason === 'API_KEY_EXPIRED' ||
            d.reason === 'API_KEY_SERVICE_BLOCKED',
        ),
      );
      if (
        hasInvalidKeyDetail ||
        /api key not valid|invalid api key|api_key_invalid/i.test(errMsg)
      ) {
        return new AIProviderError({
          status: 503,
          code: 'UPSTREAM_AUTH_ERROR',
          message:
            'El secretario de sistemas todavía no habilitó las credenciales gremiales de Google AI Studio.',
        });
      }
    } catch {
      // Non-JSON error body; fall through to status mapping
    }
  }

  const mapped = mapUpstreamStatusToError(status, retryAfterHeader);
  if (mapped.code === 'UPSTREAM_AUTH_ERROR') {
    return new AIProviderError({
      status: 503,
      code: 'UPSTREAM_AUTH_ERROR',
      message:
        'El secretario de sistemas todavía no habilitó las credenciales gremiales de Google AI Studio.',
    });
  }
  return mapped;
}

async function primeStream(
  iterable: AsyncIterable<string>,
  signal: AbortSignal,
): Promise<AsyncIterable<string>> {
  const throwAborted = (): never => {
    throw signal.reason instanceof Error
      ? signal.reason
      : new DOMException('Aborted', 'AbortError');
  };

  if (signal.aborted) {
    throwAborted();
  }

  const iterator = iterable[Symbol.asyncIterator]();
  try {
    while (true) {
      const step = await iterator.next();
      if (signal.aborted) {
        await iterator.return?.().catch(() => {});
        throwAborted();
      }
      if (step.done) {
        throw new AIProviderError({
          status: 502,
          code: 'EMPTY_UPSTREAM_RESPONSE',
          message:
            'El delegado se quedó sin quórum antes de responder. Probá reformular o mandar la consulta de nuevo.',
        });
      }
      if (step.value.length > 0) {
        const firstChunk = step.value;
        const onAbort = () => {
          void iterator.return?.().catch(() => {});
        };
        signal.addEventListener('abort', onAbort, { once: true });

        return {
          async *[Symbol.asyncIterator]() {
            try {
              yield firstChunk;
              while (true) {
                if (signal.aborted) break;
                const nextStep = await iterator.next();
                if (nextStep.done) break;
                if (nextStep.value.length > 0) {
                  yield nextStep.value;
                }
              }
            } finally {
              signal.removeEventListener('abort', onAbort);
              await iterator.return?.().catch(() => {});
            }
          },
        };
      }
    }
  } catch (err) {
    await iterator.return?.().catch(() => {});
    throw err;
  }
}

async function primeStreamWithCleanup(
  rawStream: AsyncIterable<string>,
  signal: AbortSignal,
  cleanup: () => void,
): Promise<AsyncIterable<string>> {
  try {
    return await primeStream(rawStream, signal);
  } catch (err) {
    cleanup();
    throw err;
  }
}

interface FailoverStep {
  label: string;
  authTargetLabel?: string;
  authGroup?: string;
  primingTimeoutMs?: number;
  allowAuthFallback?: boolean;
  open: (params: StreamChatParams) => Promise<AsyncIterable<string>>;
}

function combineChainErrors(
  errors: unknown[],
  authTargetLabel = 'Google AI Studio',
): AIProviderError {
  const apiErrors = errors.map((err) => (err instanceof AIProviderError ? err : null));
  const isMultiEmergency = errors.length >= 3;

  if (apiErrors.length > 0 && apiErrors.every((err) => err?.code === 'UPSTREAM_RATE_LIMIT')) {
    const retryAfterSeconds =
      [...apiErrors]
        .reverse()
        .find((err) => err?.retryAfterSeconds !== undefined)?.retryAfterSeconds ?? 15;
    return new AIProviderError({
      status: 429,
      code: 'UPSTREAM_RATE_LIMIT',
      retryAfterSeconds,
      message: isMultiEmergency
        ? 'Tanto el delegado titular, como el suplente y el de emergencia entraron en cuarto intermedio por exceso de consultas gratuitas. Probá de nuevo en unos segundos.'
        : 'Tanto el delegado titular como el suplente entraron en cuarto intermedio por exceso de consultas gratuitas. Probá de nuevo en unos segundos.',
    });
  }

  const lastErr = apiErrors[apiErrors.length - 1];
  const lastIsAuth =
    lastErr?.code === 'UPSTREAM_AUTH_ERROR' || lastErr?.code === 'MISSING_API_KEY';
  if (lastIsAuth) {
    return new AIProviderError({
      status: 503,
      code: 'UPSTREAM_AUTH_ERROR',
      message: `El secretario de sistemas todavía no habilitó las credenciales gremiales de ${authTargetLabel}.`,
    });
  }

  if (apiErrors.length > 0 && apiErrors.every((err) => err?.code === 'UPSTREAM_TIMEOUT')) {
    return new AIProviderError({
      status: 504,
      code: 'UPSTREAM_TIMEOUT',
      message: isMultiEmergency
        ? 'Ni el delegado titular, ni el suplente, ni el de emergencia consiguieron quórum a tiempo. Probá mandando una consulta más corta.'
        : 'Ni el delegado titular ni el suplente consiguieron quórum a tiempo. Probá mandando una consulta más corta.',
    });
  }

  if (
    apiErrors.length > 0 &&
    apiErrors.every((err) => err?.code === 'EMPTY_UPSTREAM_RESPONSE')
  ) {
    return new AIProviderError({
      status: 502,
      code: 'EMPTY_UPSTREAM_RESPONSE',
      message: isMultiEmergency
        ? 'Ni el delegado titular, ni el suplente, ni el de emergencia lograron dictaminar una respuesta. Probá reformular la consulta, compañero.'
        : 'Ni el delegado titular ni el suplente lograron dictaminar una respuesta. Probá reformular la consulta, compañero.',
    });
  }

  if (apiErrors.length > 0 && apiErrors.every((err) => err?.upstreamStatus === 503)) {
    return new AIProviderError({
      status: 503,
      code: 'UPSTREAM_ERROR',
      upstreamStatus: 503,
      message: isMultiEmergency
        ? 'Los servidores gratuitos de IA (titular, suplente y emergencia) están saturados en este momento. Mandá tu consulta de nuevo en unos segundos.'
        : 'Tanto el delegado titular como el suplente encontraron saturada la mesa central de IA. Mandá tu consulta de nuevo en unos segundos.',
    });
  }

  return new AIProviderError({
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: isMultiEmergency
      ? 'Ni el delegado titular, ni el suplente, ni el de emergencia lograron conectar con la mesa central de IA. Mandá tu consulta de nuevo en un momento.'
      : 'Ni el delegado titular ni el suplente lograron conectar con la mesa central de IA. Mandá tu consulta de nuevo en un momento.',
  });
}

function isAuthFailure(err: unknown): boolean {
  return (
    err instanceof AIProviderError &&
    (err.code === 'MISSING_API_KEY' || err.code === 'UPSTREAM_AUTH_ERROR')
  );
}

function formatFailureReason(err: unknown): string {
  return err instanceof AIProviderError
    ? `status=${err.status}, code=${err.code}`
    : 'unexpected_error';
}

async function openStepWithPrimingTimeout(
  step: FailoverStep,
  stepParams: StreamChatParams,
  applyPrimingTimeout: boolean,
): Promise<AsyncIterable<string>> {
  const hasPrimingTimeout = Boolean(
    applyPrimingTimeout &&
      step.primingTimeoutMs &&
      step.primingTimeoutMs < stepParams.timeoutMs,
  );
  const primingController = hasPrimingTimeout ? new AbortController() : null;
  let primingTimedOut = false;
  let primingTimer: ReturnType<typeof setTimeout> | undefined;

  const onExternalAbort = () => {
    primingController?.abort(stepParams.signal.reason);
  };

  if (primingController) {
    if (stepParams.signal.aborted) {
      primingController.abort(stepParams.signal.reason);
    } else {
      stepParams.signal.addEventListener('abort', onExternalAbort, { once: true });
      primingTimer = setTimeout(() => {
        primingTimedOut = true;
        primingController.abort(new Error('AI_PRIMARY_TIMEOUT'));
      }, step.primingTimeoutMs);
      primingTimer.unref?.();
    }
  }

  const effectiveParams = primingController
    ? { ...stepParams, signal: primingController.signal }
    : stepParams;

  try {
    const stream = await step.open(effectiveParams);
    if (primingTimer) clearTimeout(primingTimer);

    if (!primingController) {
      return stream;
    }

    return {
      async *[Symbol.asyncIterator]() {
        try {
          for await (const chunk of stream) {
            yield chunk;
          }
        } finally {
          stepParams.signal.removeEventListener('abort', onExternalAbort);
        }
      },
    };
  } catch (rawErr) {
    if (primingTimer) clearTimeout(primingTimer);
    stepParams.signal.removeEventListener('abort', onExternalAbort);

    if (primingTimedOut && !stepParams.signal.aborted) {
      throw new AIProviderError({
        status: 504,
        code: 'UPSTREAM_TIMEOUT',
        message: 'El delegado tardó demasiado en conseguir quórum. Probá de nuevo.',
      });
    }
    throw rawErr;
  }
}

async function runFailoverChain(options: {
  params: StreamChatParams;
  steps: FailoverStep[];
  defaultAuthTargetLabel?: string;
}): Promise<AsyncIterable<string>> {
  const { params, steps } = options;
  if (steps.length === 0) {
    throw new AIProviderError({
      status: 503,
      code: 'MISSING_API_KEY',
      message: 'No hay proveedores de IA configurados en el servidor.',
    });
  }

  const deadlineMs = Date.now() + params.timeoutMs;
  const attemptedErrors: unknown[] = [];
  let lastAttemptedStep: FailoverStep | null = null;
  let lastAuthTargetLabel = options.defaultAuthTargetLabel ?? 'Google AI Studio';

  let index = 0;
  while (index < steps.length) {
    const step = steps[index];
    const remainingMs = deadlineMs - Date.now();
    if (index > 0 && remainingMs <= 0) {
      attemptedErrors.push(
        new AIProviderError({
          status: 504,
          code: 'UPSTREAM_TIMEOUT',
          message: 'El delegado tardó demasiado en conseguir quórum. Probá de nuevo.',
        }),
      );
      break;
    }

    const stepTimeoutMs =
      index === 0 ? params.timeoutMs : Math.min(params.timeoutMs, Math.max(1, remainingMs));
    const fallbackFrom = lastAttemptedStep?.label;
    const stepParams: StreamChatParams = {
      ...params,
      timeoutMs: stepTimeoutMs,
      onResolved: (info) =>
        params.onResolved?.(
          index === 0
            ? info
            : {
                providerLabel: info.providerLabel,
                viaFallback: true,
                fallbackFrom:
                  info.viaFallback && info.fallbackFrom ? info.fallbackFrom : fallbackFrom,
              },
        ),
    };

    const isLastStep = index === steps.length - 1;
    try {
      return await openStepWithPrimingTimeout(step, stepParams, !isLastStep);
    } catch (err) {
      if (
        params.signal.aborted ||
        (err instanceof AIProviderError && err.code === 'UPSTREAM_CONTENT_BLOCKED')
      ) {
        throw err;
      }

      attemptedErrors.push(err);
      lastAttemptedStep = step;
      if (step.authTargetLabel) {
        lastAuthTargetLabel = step.authTargetLabel;
      }

      if (isAuthFailure(err)) {
        const nextAuthIndex = steps.findIndex(
          (candidate, candidateIdx) =>
            candidateIdx > index &&
            Boolean(candidate.allowAuthFallback) &&
            (!step.authGroup || candidate.authGroup !== step.authGroup),
        );
        if (nextAuthIndex === -1) {
          if (attemptedErrors.length === 1) {
            throw err;
          }
          break;
        }
        const nextStep = steps[nextAuthIndex];
        logWarn(
          `failover from=${step.label} to=${nextStep.label} reason=(${formatFailureReason(err)})`,
          params.requestId,
        );
        index = nextAuthIndex;
        continue;
      }

      if (isLastStep) {
        break;
      }

      const nextStep = steps[index + 1];
      logWarn(
        `failover from=${step.label} to=${nextStep.label} reason=(${formatFailureReason(err)})`,
        params.requestId,
      );
      index += 1;
    }
  }

  throw combineChainErrors(attemptedErrors, lastAuthTargetLabel);
}

export const DEFAULT_GEMINI_PRIMARY_503_RETRY_DELAYS_MS = [600] as const;
export const DEFAULT_GEMINI_FALLBACK_503_RETRY_DELAYS_MS = [600, 1200] as const;

async function sleepWithSignal(delayMs: number, signal: AbortSignal): Promise<void> {
  if (delayMs <= 0) return;
  if (signal.aborted) {
    throw signal.reason instanceof Error
      ? signal.reason
      : new DOMException('Aborted', 'AbortError');
  }

  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(
        signal.reason instanceof Error
          ? signal.reason
          : new DOMException('Aborted', 'AbortError'),
      );
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    timer.unref?.();
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export class GeminiProvider implements AIProviderAdapter {
  public readonly name = 'gemini';

  constructor(
    private readonly options: {
      apiKey: string;
      model: string;
      fallbackModel?: string;
      primaryTimeoutMs?: number;
      retry503DelayMs?: number;
      retry503DelaysMs?: number[];
      fetchImpl?: typeof fetch;
    },
  ) {}

  private getRetryDelays(role: 'primary' | 'fallback'): readonly number[] {
    if (this.options.retry503DelaysMs) {
      return this.options.retry503DelaysMs;
    }
    if (this.options.retry503DelayMs !== undefined) {
      return role === 'primary'
        ? [this.options.retry503DelayMs]
        : [this.options.retry503DelayMs, this.options.retry503DelayMs * 2];
    }
    return role === 'primary'
      ? DEFAULT_GEMINI_PRIMARY_503_RETRY_DELAYS_MS
      : DEFAULT_GEMINI_FALLBACK_503_RETRY_DELAYS_MS;
  }

  private async openModelWith503Retry(
    model: string,
    params: StreamChatParams,
    role: 'primary' | 'fallback',
  ): Promise<AsyncIterable<string>> {
    const retryDelays = this.getRetryDelays(role);
    let attempt = 0;

    while (true) {
      try {
        return await this.openAndPrimeModelStream(model, params);
      } catch (err) {
        const is503Peak =
          err instanceof AIProviderError && err.upstreamStatus === 503;
        if (!is503Peak || params.signal.aborted || attempt >= retryDelays.length) {
          throw err;
        }

        const delayMs = retryDelays[attempt];
        attempt += 1;
        logWarn(
          `retry_503 model=gemini:${model} role=${role} attempt=${attempt}/${retryDelays.length} wait=${delayMs}ms`,
          params.requestId,
        );
        await sleepWithSignal(delayMs, params.signal);
      }
    }
  }

  private async openAndPrimeModelStream(
    rawModel: string,
    params: StreamChatParams,
  ): Promise<AsyncIterable<string>> {
    const model = normalizeGeminiModelName(rawModel);
    const fetchFn = this.options.fetchImpl ?? fetch;
    const { controller, isTimedOut, cleanup } = createLinkedController(
      params.signal,
      params.timeoutMs,
    );

    const safeModel = encodeURIComponent(model);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:streamGenerateContent?alt=sse`;

    const generationConfig: Record<string, unknown> = {
      temperature: params.temperature,
      maxOutputTokens: params.maxOutputTokens,
    };
    const thinkingConfig = getGeminiThinkingConfig(model);
    if (thinkingConfig) {
      generationConfig.thinkingConfig = thinkingConfig;
    }

    const startedAt = Date.now();
    let response: Response;
    try {
      response = await fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.options.apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: params.systemPrompt }],
          },
          contents: toGeminiContents(params.messages),
          generationConfig,
        }),
      });
    } catch (err) {
      cleanup();
      const elapsedMs = Date.now() - startedAt;
      if (isTimedOut()) {
        logWarn(
          `Timeout upstream (gemini:${model}) elapsed=${elapsedMs}ms`,
          params.requestId,
        );
        throw new AIProviderError({
          status: 504,
          code: 'UPSTREAM_TIMEOUT',
          message:
            'El delegado tardó demasiado en conseguir quórum. Probá de nuevo.',
        });
      }
      if (params.signal.aborted) {
        throw err;
      }
      logWarn(
        `Error de red upstream (gemini:${model}) elapsed=${elapsedMs}ms`,
        params.requestId,
      );
      throw new AIProviderError({
        status: 502,
        code: 'UPSTREAM_NETWORK_ERROR',
        message:
          'No nos pudimos comunicar con la central de Gemini. Reintentá en unos segundos.',
      });
    }

    if (!response.ok || !response.body) {
      cleanup();
      const rawBody = await logUpstreamFailure(
        `${this.name}:${model}`,
        response,
        this.options.apiKey,
        Date.now() - startedAt,
        params.requestId,
      );
      throw mapGeminiHttpFailure(
        response.status,
        response.headers.get('retry-after'),
        rawBody,
      );
    }

    const body = response.body;
    const apiKey = this.options.apiKey;
    const rawStream: AsyncIterable<string> = {
      async *[Symbol.asyncIterator]() {
        let sawBlockReason: string | undefined;
        let emittedAnyText = false;

        try {
          for await (const payload of iterateSseDataLines(body)) {
            if (!payload || payload === '[DONE]') {
              if (payload === '[DONE]') break;
              continue;
            }
            let parsed: GeminiSseChunk;
            try {
              parsed = JSON.parse(payload);
            } catch {
              continue;
            }
            if (parsed.error) {
              const safeMsg = redactSecret(
                String(parsed.error.message ?? 'unknown').slice(0, 160),
                apiKey,
              );
              logWarn(
                `Stream error (gemini:${model}): ${safeMsg}`,
                params.requestId,
              );
              const isRateLimit =
                parsed.error.code === 429 ||
                parsed.error.status === 'RESOURCE_EXHAUSTED';
              if (isRateLimit) {
                throw new AIProviderError({
                  status: 429,
                  code: 'UPSTREAM_RATE_LIMIT',
                  retryAfterSeconds: 15,
                  upstreamStatus: 429,
                  message:
                    'La central sindical de IA entró en cuarto intermedio por exceso de consultas gratuitas. Probá de nuevo en unos segundos.',
                });
              }
              const isUnavailable =
                parsed.error.code === 503 ||
                parsed.error.status === 'UNAVAILABLE';
              throw new AIProviderError({
                status: 502,
                code: 'UPSTREAM_STREAM_ERROR',
                upstreamStatus: isUnavailable ? 503 : parsed.error.code,
                message:
                  'Se cortó el micrófono en plena asamblea. Intentá generar la respuesta otra vez.',
              });
            }

            if (
              parsed.promptFeedback?.blockReason &&
              parsed.promptFeedback.blockReason !== 'BLOCK_REASON_UNSPECIFIED'
            ) {
              sawBlockReason = parsed.promptFeedback.blockReason;
            }

            const candidate = parsed.candidates?.[0];
            const parts = candidate?.content?.parts;
            if (Array.isArray(parts)) {
              for (const part of parts) {
                if (!part.thought && typeof part.text === 'string' && part.text.length > 0) {
                  emittedAnyText = true;
                  yield part.text;
                }
              }
            }

            if (
              candidate?.finishReason &&
              GEMINI_BLOCKED_FINISH_REASONS.has(candidate.finishReason)
            ) {
              sawBlockReason = candidate.finishReason;
              break;
            }
          }

          if (sawBlockReason) {
            logWarn(
              `Gemini bloqueó la respuesta (gemini:${model}): ${sawBlockReason}`,
              params.requestId,
            );
            throw new AIProviderError({
              status: 422,
              code: 'UPSTREAM_CONTENT_BLOCKED',
              message: emittedAnyText
                ? 'La Comisión de Ética Gremial interrumpió la transmisión por exceso de picardía. Reformulá la consulta, compañero.'
                : 'Eso no pasa por la Comisión de Ética Gremial, compañero. Probá reformular la consulta dentro del Convenio Colectivo.',
            });
          }
        } catch (err) {
          if (isTimedOut()) {
            logWarn(
              `Timeout durante stream (gemini:${model}) elapsed=${Date.now() - startedAt}ms`,
              params.requestId,
            );
            throw new AIProviderError({
              status: 504,
              code: 'UPSTREAM_TIMEOUT',
              message:
                'Se venció el tiempo de la asamblea antes de terminar la respuesta.',
            });
          }
          throw err;
        } finally {
          cleanup();
        }
      },
    };

    try {
      return await primeStreamWithCleanup(rawStream, params.signal, cleanup);
    } catch (err) {
      if (err instanceof AIProviderError && err.code === 'EMPTY_UPSTREAM_RESPONSE') {
        logWarn(
          `Respuesta vacía upstream (gemini:${model}) elapsed=${Date.now() - startedAt}ms`,
          params.requestId,
        );
      }
      throw err;
    }
  }

  async openStream(params: StreamChatParams): Promise<AsyncIterable<string>> {
    if (!this.options.apiKey) {
      throw new AIProviderError({
        status: 503,
        code: 'MISSING_API_KEY',
        message:
          'El secretario de sistemas todavía no habilitó el carnet gremial de Google AI Studio en el servidor.',
      });
    }

    const primaryModel = normalizeGeminiModelName(this.options.model);
    const fallbackModel = this.options.fallbackModel
      ? normalizeGeminiModelName(this.options.fallbackModel)
      : '';
    const hasFallback = Boolean(fallbackModel && fallbackModel !== primaryModel);

    if (!hasFallback) {
      const stream = await this.openModelWith503Retry(
        primaryModel,
        params,
        'fallback',
      );
      params.onResolved?.({
        providerLabel: `gemini:${primaryModel}`,
        viaFallback: false,
      });
      return stream;
    }

    const steps: FailoverStep[] = [
      {
        label: `gemini:${primaryModel}`,
        authTargetLabel: 'Google AI Studio',
        authGroup: `gemini:${this.options.apiKey}`,
        primingTimeoutMs: this.options.primaryTimeoutMs,
        open: async (p) => {
          const stream = await this.openModelWith503Retry(
            primaryModel,
            p,
            'primary',
          );
          p.onResolved?.({
            providerLabel: `gemini:${primaryModel}`,
            viaFallback: false,
          });
          return stream;
        },
      },
      {
        label: `gemini:${fallbackModel}`,
        authTargetLabel: 'Google AI Studio',
        authGroup: `gemini:${this.options.apiKey}`,
        open: async (p) => {
          const stream = await this.openModelWith503Retry(
            fallbackModel,
            p,
            'fallback',
          );
          p.onResolved?.({
            providerLabel: `gemini:${fallbackModel}`,
            viaFallback: true,
            fallbackFrom: `gemini:${primaryModel}`,
          });
          return stream;
        },
      },
    ];

    return runFailoverChain({
      params,
      steps,
      defaultAuthTargetLabel: 'Google AI Studio',
    });
  }
}

export interface FailoverStepConfig {
  adapter: AIProviderAdapter;
  label?: string;
  authTargetLabel?: string;
  authGroup?: string;
  primingTimeoutMs?: number;
  allowAuthFallback?: boolean;
}

export type FallbackAIProviderOptions =
  | {
      steps: FailoverStepConfig[];
      defaultAuthTargetLabel?: string;
    }
  | {
      primary: AIProviderAdapter;
      fallback: AIProviderAdapter;
      primaryLabel?: string;
      fallbackLabel?: string;
      primaryTimeoutMs?: number;
      allowAuthFallback?: boolean;
    };

export class FallbackAIProvider implements AIProviderAdapter {
  public readonly name: string;
  private readonly steps: FailoverStepConfig[];
  private readonly defaultAuthTargetLabel: string;

  constructor(options: FallbackAIProviderOptions) {
    if ('steps' in options) {
      this.steps = options.steps;
      this.defaultAuthTargetLabel =
        options.defaultAuthTargetLabel ?? 'su proveedor de IA';
    } else {
      this.steps = [
        {
          adapter: options.primary,
          label: options.primaryLabel ?? options.primary.name,
          primingTimeoutMs: options.primaryTimeoutMs,
        },
        {
          adapter: options.fallback,
          label: options.fallbackLabel ?? options.fallback.name,
          allowAuthFallback: options.allowAuthFallback,
        },
      ];
      this.defaultAuthTargetLabel = 'del proveedor de IA';
    }
    this.name = this.steps.map((step) => step.adapter.name).join('->');
  }

  async openStream(params: StreamChatParams): Promise<AsyncIterable<string>> {
    const chainSteps: FailoverStep[] = this.steps.map((step) => ({
      label: step.label ?? step.adapter.name,
      authTargetLabel: step.authTargetLabel ?? this.defaultAuthTargetLabel,
      authGroup: step.authGroup,
      primingTimeoutMs: step.primingTimeoutMs,
      allowAuthFallback: step.allowAuthFallback,
      open: (stepParams) => step.adapter.openStream(stepParams),
    }));

    return runFailoverChain({
      params,
      steps: chainSteps,
      defaultAuthTargetLabel: this.defaultAuthTargetLabel,
    });
  }
}

export class MockProvider implements AIProviderAdapter {
  public readonly name = 'mock';

  async openStream(params: StreamChatParams): Promise<AsyncIterable<string>> {
    params.onResolved?.({
      providerLabel: 'mock:cgt-mock',
      viaFallback: false,
    });
    const lastUser = params.messages[params.messages.length - 1]?.content ?? '';
    const reply = [
      `Escuchame una cosa, compañero: recibimos tu consulta sobre **"${lastUser.slice(0, 60)}"** en la mesa de entradas.\n\n`,
      `Antes de resolverlo, te aclaro lo que dice el **Artículo 14 bis del Convenio Colectivo 404/26**:\n`,
      `- Ningún laburante puede afrontar ese trámite sin un cuarto intermedio previo con facturas.\n`,
      `- Si la patronal insiste con apurarte, metemos asamblea permanente y plantamos piquete con bombos y redoblantes en la puerta.\n\n`,
      `¿Querés que redactemos el telegrama o pasamos directo al choripán? 🥁`,
    ].join('');

    const chunks = reply.match(/.{1,14}/gs) ?? [reply];

    return {
      async *[Symbol.asyncIterator]() {
        for (const chunk of chunks) {
          if (params.signal.aborted) break;
          await new Promise<void>((resolve) => {
            if (params.signal.aborted) {
              resolve();
              return;
            }
            const onAbort = () => {
              clearTimeout(t);
              resolve();
            };
            const t = setTimeout(() => {
              params.signal.removeEventListener('abort', onAbort);
              resolve();
            }, 18);
            t.unref?.();
            params.signal.addEventListener('abort', onAbort, { once: true });
          });
          if (params.signal.aborted) break;
          yield chunk;
        }
      },
    };
  }
}

function createSingleProvider(
  provider: AppConfig['aiProvider'],
  options: {
    apiKey: string;
    baseUrl: string;
    model: string;
    fallbackModel?: string;
    primaryTimeoutMs?: number;
    retry503DelaysMs?: number[];
    fetchImpl?: typeof fetch;
  },
): AIProviderAdapter {
  if (provider === 'mock') {
    return new MockProvider();
  }
  if (provider === 'gemini') {
    return new GeminiProvider({
      apiKey: options.apiKey,
      model: options.model,
      fallbackModel: options.fallbackModel,
      primaryTimeoutMs: options.primaryTimeoutMs,
      retry503DelaysMs: options.retry503DelaysMs,
      fetchImpl: options.fetchImpl,
    });
  }
  return new OpenAICompatibleProvider({
    apiKey: options.apiKey,
    baseUrl: options.baseUrl,
    model: options.model,
    fetchImpl: options.fetchImpl,
  });
}

function resolveAuthTargetLabel(
  provider: AppConfig['aiProvider'],
  baseUrl = '',
): string {
  if (provider === 'gemini') return 'Google AI Studio';
  if (provider === 'openai-compatible') {
    const normalizedUrl = baseUrl.toLowerCase();
    if (normalizedUrl.includes('api.groq.com')) return 'Groq';
    if (normalizedUrl.includes('api.mistral.ai')) return 'Mistral';
    if (normalizedUrl.includes('integrate.api.nvidia.com')) return 'NVIDIA NIM';
  }
  return 'su proveedor de IA';
}

interface ProviderTargetSpec {
  provider: AppConfig['aiProvider'];
  apiKey: string;
  baseUrl: string;
  model: string;
}

function isSameProviderTarget(a: ProviderTargetSpec, b: ProviderTargetSpec): boolean {
  const modelA = a.provider === 'gemini' ? normalizeGeminiModelName(a.model) : a.model;
  const modelB = b.provider === 'gemini' ? normalizeGeminiModelName(b.model) : b.model;
  return (
    a.provider === b.provider &&
    modelA === modelB &&
    a.apiKey === b.apiKey &&
    (a.provider !== 'openai-compatible' || a.baseUrl === b.baseUrl)
  );
}

function makeAuthGroup(target: ProviderTargetSpec): string {
  if (target.provider === 'openai-compatible') {
    return `${target.provider}:${target.baseUrl}:${target.apiKey}`;
  }
  return `${target.provider}:${target.apiKey}`;
}

export function createAIProvider(
  config: AppConfig,
  fetchImpl?: typeof fetch,
): AIProviderAdapter {
  const hasCrossProviderFallback = Boolean(config.aiFallbackProvider);
  const hasUsableEmergency =
    Boolean(config.aiEmergencyProvider) &&
    (config.aiEmergencyProvider === 'mock' ||
      config.aiEmergencyApiKey.length > 0 ||
      (config.aiEmergencyProvider === config.aiProvider &&
        config.aiApiKey.length > 0));

  if (!hasCrossProviderFallback && !hasUsableEmergency) {
    return createSingleProvider(config.aiProvider, {
      apiKey: config.aiApiKey,
      baseUrl: config.aiBaseUrl,
      model: config.aiModel,
      fallbackModel: config.aiFallbackModel,
      primaryTimeoutMs: config.aiPrimaryTimeoutMs,
      fetchImpl,
    });
  }

  const targets: ProviderTargetSpec[] = [];
  const steps: FailoverStepConfig[] = [];

  const appendStep = (
    target: ProviderTargetSpec,
    options?: {
      fallbackModel?: string;
      primaryTimeoutMs?: number;
      primingTimeoutMs?: number;
      retry503DelaysMs?: number[];
      allowAuthFallback?: boolean;
    },
  ) => {
    if (targets.some((existing) => isSameProviderTarget(existing, target))) {
      return;
    }
    targets.push(target);
    steps.push({
      adapter: createSingleProvider(target.provider, {
        apiKey: target.apiKey,
        baseUrl: target.baseUrl,
        model: target.model,
        fallbackModel: options?.fallbackModel,
        primaryTimeoutMs: options?.primaryTimeoutMs,
        retry503DelaysMs: options?.retry503DelaysMs,
        fetchImpl,
      }),
      label: formatProviderLabel(target.provider, target.model, target.baseUrl),
      authTargetLabel: resolveAuthTargetLabel(target.provider, target.baseUrl),
      authGroup: makeAuthGroup(target),
      primingTimeoutMs: options?.primingTimeoutMs,
      allowAuthFallback: options?.allowAuthFallback,
    });
  };

  const splitGeminiIntoChain =
    config.aiProvider === 'gemini' &&
    !hasCrossProviderFallback &&
    Boolean(config.aiFallbackModel) &&
    normalizeGeminiModelName(config.aiFallbackModel) !==
      normalizeGeminiModelName(config.aiModel) &&
    hasUsableEmergency;

  if (splitGeminiIntoChain) {
    appendStep(
      {
        provider: 'gemini',
        apiKey: config.aiApiKey,
        baseUrl: config.aiBaseUrl,
        model: normalizeGeminiModelName(config.aiModel),
      },
      {
        primingTimeoutMs: config.aiPrimaryTimeoutMs,
        retry503DelaysMs: [...DEFAULT_GEMINI_PRIMARY_503_RETRY_DELAYS_MS],
      },
    );
    appendStep(
      {
        provider: 'gemini',
        apiKey: config.aiApiKey,
        baseUrl: config.aiBaseUrl,
        model: normalizeGeminiModelName(config.aiFallbackModel),
      },
      {
        primingTimeoutMs: config.aiPrimaryTimeoutMs,
        retry503DelaysMs: [...DEFAULT_GEMINI_PRIMARY_503_RETRY_DELAYS_MS],
      },
    );
  } else {
    appendStep(
      {
        provider: config.aiProvider,
        apiKey: config.aiApiKey,
        baseUrl: config.aiBaseUrl,
        model: config.aiModel,
      },
      {
        fallbackModel: hasCrossProviderFallback ? undefined : config.aiFallbackModel,
        primaryTimeoutMs: hasCrossProviderFallback ? undefined : config.aiPrimaryTimeoutMs,
        primingTimeoutMs: config.aiPrimaryTimeoutMs,
      },
    );
  }

  if (config.aiFallbackProvider) {
    const fallbackModel = config.aiFallbackModel || config.aiModel;
    const fallbackApiKey =
      config.aiFallbackApiKey ||
      (config.aiFallbackProvider === config.aiProvider ? config.aiApiKey : '');
    appendStep(
      {
        provider: config.aiFallbackProvider,
        apiKey: fallbackApiKey,
        baseUrl: config.aiFallbackBaseUrl,
        model: fallbackModel,
      },
      {
        primingTimeoutMs: hasUsableEmergency ? config.aiPrimaryTimeoutMs : undefined,
        allowAuthFallback:
          config.aiFallbackProvider === 'mock' ||
          Boolean(
            config.aiFallbackApiKey && config.aiFallbackApiKey !== config.aiApiKey,
          ),
      },
    );
  }

  if (hasUsableEmergency && config.aiEmergencyProvider) {
    const emergencyModel =
      config.aiEmergencyModel ||
      (config.aiEmergencyProvider === 'gemini'
        ? 'gemini-3.5-flash-lite'
        : 'openai/gpt-oss-120b');
    const emergencyApiKey =
      config.aiEmergencyApiKey ||
      (config.aiEmergencyProvider === config.aiProvider ? config.aiApiKey : '');
    appendStep(
      {
        provider: config.aiEmergencyProvider,
        apiKey: emergencyApiKey,
        baseUrl: config.aiEmergencyBaseUrl,
        model: emergencyModel,
      },
      {
        allowAuthFallback:
          config.aiEmergencyProvider === 'mock' ||
          Boolean(emergencyApiKey && emergencyApiKey !== config.aiApiKey),
      },
    );
  }

  if (steps.length === 1) {
    return steps[0].adapter;
  }

  return new FallbackAIProvider({
    steps,
    defaultAuthTargetLabel: resolveAuthTargetLabel(config.aiProvider, config.aiBaseUrl),
  });
}
