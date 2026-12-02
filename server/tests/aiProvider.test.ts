import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config/env.js';
import {
  AIProviderError,
  GeminiProvider,
  OpenAICompatibleProvider,
  createAIProvider,
  getGeminiThinkingConfig,
} from '../services/aiProvider.js';

function streamFromChunks(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

describe('AIProvider adapters', () => {
  it('OpenAICompatibleProvider parses SSE split across chunks and UTF-8 boundaries', async () => {
    const encoder = new TextEncoder();
    const rawSse = [
      'data: {"choices":[{"delta":{"content":"¡Hola "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"compañero! 🥁"}}]}\n\n',
      'data: [DONE]\n\n',
    ].join('');

    const bytes = encoder.encode(rawSse);
    // Split right in the middle of the multi-byte emoji and JSON lines
    const splitPoint1 = Math.floor(bytes.length * 0.35);
    const splitPoint2 = bytes.length - 16;
    const chunks = [
      bytes.slice(0, splitPoint1),
      bytes.slice(splitPoint1, splitPoint2),
      bytes.slice(splitPoint2),
    ];

    const fakeFetch = vi.fn(async () => {
      return new Response(streamFromChunks(chunks), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const provider = new OpenAICompatibleProvider({
      apiKey: 'gsk_test_key',
      baseUrl: 'https://api.groq.com/openai/v1/',
      model: 'openai/gpt-oss-120b',
      fetchImpl: fakeFetch,
    });

    let resolvedInfo: unknown = null;
    const stream = await provider.openStream({
      systemPrompt: 'Sos delegado',
      messages: [{ role: 'user', content: 'Hola' }],
      temperature: 0.8,
      maxOutputTokens: 700,
      timeoutMs: 5000,
      signal: new AbortController().signal,
      onResolved: (info) => {
        resolvedInfo = info;
      },
    });

    let collected = '';
    for await (const delta of stream) {
      collected += delta;
    }

    expect(collected).toBe('¡Hola compañero! 🥁');
    expect(resolvedInfo).toEqual({
      providerLabel: 'groq:openai/gpt-oss-120b',
      viaFallback: false,
    });
    expect(fakeFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = (fakeFetch as unknown as ReturnType<typeof vi.fn>)
      .mock.calls[0];
    expect(calledUrl).toBe('https://api.groq.com/openai/v1/chat/completions');
    const parsedBody = JSON.parse(calledInit.body as string);
    expect(parsedBody.max_completion_tokens).toBe(700);
    expect(parsedBody.max_tokens).toBeUndefined();
    expect(parsedBody.reasoning_effort).toBe('low');
    expect(parsedBody.temperature).toBe(0.8);
    expect(parsedBody.messages[0]).toEqual({
      role: 'system',
      content: 'Sos delegado',
    });
  });

  it('OpenAICompatibleProvider ignores delta.reasoning and emits only delta.content for gpt-oss-120b', async () => {
    const encoder = new TextEncoder();
    const rawSse = [
      'data: {"choices":[{"delta":{"reasoning":"Pensando internamente en secreto..."}}]}\n\n',
      'data: {"choices":[{"delta":{"reasoning_content":"Más razonamiento..."}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"Pará un poco "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"compañero."}}]}\n\n',
      'data: [DONE]\n\n',
    ].join('');

    const fakeFetch = vi.fn(async () => {
      return new Response(streamFromChunks([encoder.encode(rawSse)]), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const provider = new OpenAICompatibleProvider({
      apiKey: 'gsk_test_key',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'openai/gpt-oss-120b',
      fetchImpl: fakeFetch,
    });

    const stream = await provider.openStream({
      systemPrompt: 'Sos delegado',
      messages: [{ role: 'user', content: 'Hola' }],
      temperature: 0.8,
      maxOutputTokens: 350,
      timeoutMs: 5000,
      signal: new AbortController().signal,
    });

    let collected = '';
    for await (const delta of stream) {
      collected += delta;
    }

    expect(collected).toBe('Pará un poco compañero.');
    const [, calledInit] = (fakeFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    const parsedBody = JSON.parse(calledInit.body as string);
    expect(parsedBody.max_completion_tokens).toBe(700);
    expect(parsedBody.reasoning_effort).toBe('low');
  });

  it('OpenAICompatibleProvider throws structured AIProviderError when key missing or 429', async () => {
    const missingKeyProvider = new OpenAICompatibleProvider({
      apiKey: '',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'openai/gpt-oss-120b',
    });

    await expect(
      missingKeyProvider.openStream({
        systemPrompt: 'test',
        messages: [{ role: 'user', content: 'hola' }],
        temperature: 0.8,
        maxOutputTokens: 700,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ status: 503, code: 'MISSING_API_KEY' });

    const rateLimitedFetch = vi.fn(async () => {
      return new Response('Too many requests', {
        status: 429,
        headers: { 'Retry-After': '12' },
      });
    }) as unknown as typeof fetch;

    const provider429 = new OpenAICompatibleProvider({
      apiKey: 'gsk_secret_do_not_leak',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'openai/gpt-oss-120b',
      fetchImpl: rateLimitedFetch,
    });

    try {
      await provider429.openStream({
        systemPrompt: 'test',
        messages: [{ role: 'user', content: 'hola' }],
        temperature: 0.8,
        maxOutputTokens: 100,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      });
      expect.fail('Expected AIProviderError');
    } catch (err) {
      expect(err).toBeInstanceOf(AIProviderError);
      const apiErr = err as AIProviderError;
      expect(apiErr.status).toBe(429);
      expect(apiErr.retryAfterSeconds).toBe(12);
      expect(apiErr.message).not.toContain('gsk_secret_do_not_leak');
    }
  });

  it('GeminiProvider sends x-goog-api-key header, disables thinking on 2.5-flash, skips thought parts, and merges same-role turns', async () => {
    const encoder = new TextEncoder();
    const ssePayload = [
      'data: {"candidates":[{"content":{"parts":[{"text":"internal thinking","thought":true}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"Paritaria "}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"cerrada"}]}}]}\n\n',
    ].join('');

    const fakeFetch = vi.fn(async () => {
      return new Response(streamFromChunks([encoder.encode(ssePayload)]), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const gemini = new GeminiProvider({
      apiKey: 'AIza_secret_key',
      model: 'gemini-2.5-flash',
      fetchImpl: fakeFetch,
    });

    const stream = await gemini.openStream({
      systemPrompt: 'Sos Chat CGT',
      messages: [
        { role: 'user', content: 'Hola' },
        { role: 'user', content: 'Seguís ahí?' },
        { role: 'assistant', content: 'Buenas' },
        { role: 'user', content: 'Todo bien?' },
      ],
      temperature: 0.7,
      maxOutputTokens: 300,
      timeoutMs: 5000,
      signal: new AbortController().signal,
    });

    let out = '';
    for await (const delta of stream) {
      out += delta;
    }

    expect(out).toBe('Paritaria cerrada');
    const [calledUrl, calledInit] = (fakeFetch as unknown as ReturnType<typeof vi.fn>)
      .mock.calls[0];
    expect(calledUrl).not.toContain('AIza_secret_key');
    expect((calledInit.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'AIza_secret_key',
    );
    const body = JSON.parse(calledInit.body as string);
    expect(body.contents).toHaveLength(3);
    expect(body.contents[0].parts[0].text).toContain('Hola\n\nSeguís ahí?');
    expect(body.contents[1].role).toBe('model');
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
  });

  it('loadConfig defaults to Gemma 4 31B primary, Gemma 4 26B fallback, temp 0.8, 350 tokens, and 6-msg / 2000-char history cap', () => {
    const cfg = loadConfig({});
    expect(cfg.aiProvider).toBe('gemini');
    expect(cfg.aiModel).toBe('gemma-4-31b-it');
    expect(cfg.aiFallbackModel).toBe('gemma-4-26b-a4b-it');
    expect(cfg.aiTemperature).toBe(0.8);
    expect(cfg.maxOutputTokens).toBe(350);
    expect(cfg.maxHistoryMessages).toBe(6);
    expect(cfg.maxHistoryChars).toBe(2000);

    const cross = loadConfig({
      AI_PROVIDER: 'gemini',
      AI_MODEL: 'gemma-4-31b-it',
      AI_FALLBACK_PROVIDER: 'openai-compatible',
      AI_FALLBACK_MODEL: 'openai/gpt-oss-120b',
      AI_TEMPERATURE: '0.8',
      MAX_OUTPUT_TOKENS: '700',
    });
    expect(cross.aiFallbackModel).toBe('openai/gpt-oss-120b');
    expect(cross.aiTemperature).toBe(0.8);
    expect(cross.maxOutputTokens).toBe(700);
  });

  it('getGeminiThinkingConfig configures MINIMAL on Gemma 4 and avoids 2.5 thinkingBudget on Gemini 3.x', () => {
    expect(getGeminiThinkingConfig('gemma-4-31b-it')).toEqual({
      thinkingLevel: 'MINIMAL',
    });
    expect(getGeminiThinkingConfig('models/gemma-4-31b-it')).toEqual({
      thinkingLevel: 'MINIMAL',
    });
    expect(getGeminiThinkingConfig('gemma-4-26b-a4b-it')).toEqual({
      thinkingLevel: 'MINIMAL',
    });
    expect(getGeminiThinkingConfig('gemini-3.8-flash')).toEqual({
      thinkingLevel: 'LOW',
    });
    expect(getGeminiThinkingConfig('models/gemini-3.8-flash')).toEqual({
      thinkingLevel: 'LOW',
    });
    expect(getGeminiThinkingConfig('gemini-3.0-flash')).toEqual({
      thinkingLevel: 'MINIMAL',
    });
    expect(getGeminiThinkingConfig('gemini-3.0-flash-preview')).toEqual({
      thinkingLevel: 'MINIMAL',
    });
    expect(getGeminiThinkingConfig('gemini-2.5-flash')).toEqual({
      thinkingBudget: 0,
    });
    expect(getGeminiThinkingConfig('gemini-2.5-pro')).toBeUndefined();
    expect(getGeminiThinkingConfig('gemini-2.0-flash')).toBeUndefined();
  });

  it('GeminiProvider retries transient 503 after 600ms on primary, retries up to twice on fallback (600ms + 1200ms), and jumps on 429', async () => {
    vi.useFakeTimers();
    try {
      const encoder = new TextEncoder();
      const fallbackSse = [
        'data: {"candidates":[{"content":{"parts":[{"text":"pensamiento oculto","thought":true}]}}]}\n\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"Atiende el delegado suplente, "}]}}]}\n\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"compañero."}]}}]}\n\n',
      ].join('');

      const cfg = loadConfig({
        AI_PROVIDER: 'gemini',
        AI_API_KEY: 'AIza_test_key',
      });

      // 1) Transient 503 on 31B recovers on the 600ms retry
      let attempt31 = 0;
      const fetchRecover = vi.fn(async (url: string | URL | Request) => {
        attempt31 += 1;
        expect(String(url)).toContain('gemma-4-31b-it:streamGenerateContent');
        if (attempt31 === 1) {
          return new Response(
            JSON.stringify({
              error: { code: 503, message: 'High demand', status: 'UNAVAILABLE' },
            }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(streamFromChunks([encoder.encode(fallbackSse)]), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }) as unknown as typeof fetch;

      const providerRecover = createAIProvider(cfg, fetchRecover);
      let resolvedRecover: unknown = null;
      const recoverPromise = providerRecover.openStream({
        systemPrompt: 'Sos Chat CGT',
        messages: [{ role: 'user', content: 'Hola 503' }],
        temperature: cfg.aiTemperature,
        maxOutputTokens: cfg.maxOutputTokens,
        timeoutMs: 5000,
        signal: new AbortController().signal,
        onResolved: (info) => {
          resolvedRecover = info;
        },
      });

      await vi.advanceTimersByTimeAsync(599);
      expect(fetchRecover).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      const recoverStream = await recoverPromise;
      let recoveredText = '';
      for await (const delta of recoverStream) recoveredText += delta;
      expect(recoveredText).toBe('Atiende el delegado suplente, compañero.');
      expect(fetchRecover).toHaveBeenCalledTimes(2);
      expect(resolvedRecover).toEqual({
        providerLabel: 'gemini:gemma-4-31b-it',
        viaFallback: false,
      });

      // 2) Persistent 503 on 31B retries once (600ms) then jumps to 26B, which survives 2x 503 (600ms + 1200ms)
      let calls26 = 0;
      const fetchDual503 = vi.fn(async (url: string | URL | Request) => {
        if (String(url).includes('gemma-4-31b-it')) {
          return new Response(
            JSON.stringify({
              error: { code: 503, message: 'High demand', status: 'UNAVAILABLE' },
            }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          );
        }
        calls26 += 1;
        if (calls26 <= 2) {
          return new Response(
            JSON.stringify({
              error: { code: 503, message: 'Fallback spike', status: 'UNAVAILABLE' },
            }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(streamFromChunks([encoder.encode(fallbackSse)]), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }) as unknown as typeof fetch;

      const providerDual503 = createAIProvider(cfg, fetchDual503);
      let resolvedFallback503: unknown = null;
      const dual503Promise = providerDual503.openStream({
        systemPrompt: 'Sos Chat CGT',
        messages: [{ role: 'user', content: 'Hola dual 503' }],
        temperature: cfg.aiTemperature,
        maxOutputTokens: cfg.maxOutputTokens,
        timeoutMs: 5000,
        signal: new AbortController().signal,
        onResolved: (info) => {
          resolvedFallback503 = info;
        },
      });

      await vi.advanceTimersByTimeAsync(600 + 600 + 1200);
      const streamDual503 = await dual503Promise;
      let outDual503 = '';
      for await (const delta of streamDual503) outDual503 += delta;
      expect(outDual503).toBe('Atiende el delegado suplente, compañero.');
      expect(fetchDual503).toHaveBeenCalledTimes(5); // 2x 31B + 3x 26B
      expect(resolvedFallback503).toEqual({
        providerLabel: 'gemini:gemma-4-26b-a4b-it',
        viaFallback: true,
        fallbackFrom: 'gemini:gemma-4-31b-it',
      });

      // 3) 429 on 31B skips retry and jumps immediately to 26B
      const fakeFetch429 = vi.fn(async (url: string | URL | Request) => {
        if (String(url).includes('gemma-4-31b-it')) {
          return new Response('Quota exceeded', {
            status: 429,
            headers: { 'Retry-After': '10' },
          });
        }
        return new Response(streamFromChunks([encoder.encode(fallbackSse)]), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }) as unknown as typeof fetch;

      const provider429 = createAIProvider(cfg, fakeFetch429);
      let resolved429: unknown = null;
      const stream429 = await provider429.openStream({
        systemPrompt: 'Sos Chat CGT',
        messages: [{ role: 'user', content: 'Hola' }],
        temperature: cfg.aiTemperature,
        maxOutputTokens: cfg.maxOutputTokens,
        timeoutMs: 5000,
        signal: new AbortController().signal,
        onResolved: (info) => {
          resolved429 = info;
        },
      });

      let out = '';
      for await (const delta of stream429) out += delta;

      expect(out).toBe('Atiende el delegado suplente, compañero.');
      expect(out).not.toContain('pensamiento oculto');
      expect(resolved429).toEqual({
        providerLabel: 'gemini:gemma-4-26b-a4b-it',
        viaFallback: true,
        fallbackFrom: 'gemini:gemma-4-31b-it',
      });
      expect(fakeFetch429).toHaveBeenCalledTimes(2);

      const calls = (fakeFetch429 as unknown as ReturnType<typeof vi.fn>).mock.calls;
      expect(String(calls[0][0])).toContain('gemma-4-31b-it:streamGenerateContent');
      const primaryBody = JSON.parse(calls[0][1].body as string);
      expect(primaryBody.systemInstruction.parts[0].text).toBe('Sos Chat CGT');
      expect(primaryBody.generationConfig.thinkingConfig).toEqual({
        thinkingLevel: 'MINIMAL',
      });
      expect(primaryBody.generationConfig.temperature).toBe(0.8);
      expect(primaryBody.generationConfig.maxOutputTokens).toBe(350);

      expect(String(calls[1][0])).toContain('gemma-4-26b-a4b-it:streamGenerateContent');
      const fallbackBody = JSON.parse(calls[1][1].body as string);
      expect(fallbackBody.generationConfig.thinkingConfig).toEqual({
        thinkingLevel: 'MINIMAL',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('GeminiProvider retries fallback when primary fails at stream start (network, SSE error, or empty stream)', async () => {
    const encoder = new TextEncoder();

    // Case 1: SSE error event on initial chunk
    const fetchSseStartErr = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('gemini-3.8-flash')) {
        return new Response(
          streamFromChunks([
            encoder.encode('data: {"error":{"code":503,"message":"Overloaded"}}\n\n'),
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      return new Response(
        streamFromChunks([
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"Acá está el respaldo"}]}}]}\n\n',
          ),
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      );
    }) as unknown as typeof fetch;

    const provider1 = new GeminiProvider({
      apiKey: 'AIza_test',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: fetchSseStartErr,
    });

    const stream1 = await provider1.openStream({
      systemPrompt: 'Sos Chat CGT',
      messages: [{ role: 'user', content: 'Hola' }],
      temperature: 0.8,
      maxOutputTokens: 700,
      timeoutMs: 5000,
      signal: new AbortController().signal,
    });
    let text1 = '';
    for await (const c of stream1) text1 += c;
    expect(text1).toBe('Acá está el respaldo');

    // Case 2: Primary network error + fallback succeeds
    const fetchNetworkErr = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('gemini-3.8-flash')) {
        throw new Error('ECONNRESET');
      }
      return new Response(
        streamFromChunks([
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"Respaldo tras corte de red"}]}}]}\n\n',
          ),
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      );
    }) as unknown as typeof fetch;

    const provider2 = new GeminiProvider({
      apiKey: 'AIza_test',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: fetchNetworkErr,
    });
    const stream2 = await provider2.openStream({
      systemPrompt: 'Sos Chat CGT',
      messages: [{ role: 'user', content: 'Hola' }],
      temperature: 0.8,
      maxOutputTokens: 700,
      timeoutMs: 5000,
      signal: new AbortController().signal,
    });
    let text2 = '';
    for await (const c of stream2) text2 += c;
    expect(text2).toBe('Respaldo tras corte de red');

    // Case 3: Primary yields only thoughts (0 visible chunks) -> retries fallback
    const fetchEmptyPrimary = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('gemini-3.8-flash')) {
        return new Response(
          streamFromChunks([
            encoder.encode(
              'data: {"candidates":[{"finishReason":"MAX_TOKENS","content":{"parts":[{"text":"internal","thought":true}]}}]}\n\n',
            ),
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      return new Response(
        streamFromChunks([
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"Contestó el suplente"}]}}]}\n\n',
          ),
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      );
    }) as unknown as typeof fetch;

    const provider3 = new GeminiProvider({
      apiKey: 'AIza_test',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: fetchEmptyPrimary,
    });
    const stream3 = await provider3.openStream({
      systemPrompt: 'Sos Chat CGT',
      messages: [{ role: 'user', content: 'Hola' }],
      temperature: 0.95,
      maxOutputTokens: 350,
      timeoutMs: 5000,
      signal: new AbortController().signal,
    });
    let text3 = '';
    for await (const c of stream3) text3 += c;
    expect(text3).toBe('Contestó el suplente');
  });

  it('GeminiProvider returns humorous CGT error without leaking secrets on safety blocks or dual failure', async () => {
    const encoder = new TextEncoder();

    // Prompt safety block
    const blockedFetch = vi.fn(async () => {
      return new Response(
        streamFromChunks([
          encoder.encode('data: {"promptFeedback":{"blockReason":"SAFETY"}}\n\n'),
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      );
    }) as unknown as typeof fetch;

    const blockedProvider = new GeminiProvider({
      apiKey: 'AIza_do_not_leak',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: blockedFetch,
    });

    await expect(
      blockedProvider.openStream({
        systemPrompt: 'Sos Chat CGT',
        messages: [{ role: 'user', content: 'algo picante' }],
        temperature: 0.8,
        maxOutputTokens: 700,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: 'UPSTREAM_CONTENT_BLOCKED',
    });
    // Safety block shouldn't waste a fallback call
    expect(blockedFetch).toHaveBeenCalledTimes(1);

    // Dual 429 failure
    const dual429Fetch = vi.fn(async () => {
      return new Response('RESOURCE_EXHAUSTED AIza_do_not_leak', {
        status: 429,
        headers: { 'Retry-After': '22' },
      });
    }) as unknown as typeof fetch;

    const dualProvider = new GeminiProvider({
      apiKey: 'AIza_do_not_leak',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: dual429Fetch,
    });

    try {
      await dualProvider.openStream({
        systemPrompt: 'Sos Chat CGT',
        messages: [{ role: 'user', content: 'hola' }],
        temperature: 0.95,
        maxOutputTokens: 350,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      });
      expect.fail('Expected dual failure AIProviderError');
    } catch (err) {
      expect(err).toBeInstanceOf(AIProviderError);
      const apiErr = err as AIProviderError;
      expect(apiErr.status).toBe(429);
      expect(apiErr.code).toBe('UPSTREAM_RATE_LIMIT');
      expect(apiErr.retryAfterSeconds).toBe(22);
      expect(apiErr.message).toContain('cuarto intermedio');
      expect(apiErr.message).not.toContain('AIza_do_not_leak');
      expect(apiErr.message).not.toContain('RESOURCE_EXHAUSTED');
    }
    expect(dual429Fetch).toHaveBeenCalledTimes(2);
  });

  it('GeminiProvider does not retry when client aborts or fallback matches primary model', async () => {
    const abortController = new AbortController();
    const abortFetch = vi.fn(async () => {
      abortController.abort();
      throw new DOMException('Aborted', 'AbortError');
    }) as unknown as typeof fetch;

    const providerAbort = new GeminiProvider({
      apiKey: 'AIza_test',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: abortFetch,
    });

    await expect(
      providerAbort.openStream({
        systemPrompt: 'test',
        messages: [{ role: 'user', content: 'hola' }],
        temperature: 0.8,
        maxOutputTokens: 700,
        timeoutMs: 5000,
        signal: abortController.signal,
      }),
    ).rejects.toThrow();
    expect(abortFetch).toHaveBeenCalledTimes(1);

    const sameModelFetch = vi.fn(async () => {
      return new Response('Rate limited', { status: 429 });
    }) as unknown as typeof fetch;

    const providerSameModel = new GeminiProvider({
      apiKey: 'AIza_test',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.8-flash',
      fetchImpl: sameModelFetch,
    });

    await expect(
      providerSameModel.openStream({
        systemPrompt: 'test',
        messages: [{ role: 'user', content: 'hola' }],
        temperature: 0.95,
        maxOutputTokens: 350,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ status: 429, code: 'UPSTREAM_RATE_LIMIT' });
    expect(sameModelFetch).toHaveBeenCalledTimes(1);
  });

  it('GeminiProvider classifies HTTP 400 API_KEY_INVALID and HTTP 400 promptFeedback blocks without retrying fallback', async () => {
    const badKeyFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          error: {
            code: 400,
            message: 'API key not valid. Please pass a valid API key.',
            status: 'INVALID_ARGUMENT',
            details: [{ reason: 'API_KEY_INVALID' }],
          },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const badKeyProvider = new GeminiProvider({
      apiKey: 'AIza_invalid_typo',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: badKeyFetch,
    });

    await expect(
      badKeyProvider.openStream({
        systemPrompt: 'test',
        messages: [{ role: 'user', content: 'hola' }],
        temperature: 0.8,
        maxOutputTokens: 700,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({
      status: 503,
      code: 'UPSTREAM_AUTH_ERROR',
    });
    expect(badKeyFetch).toHaveBeenCalledTimes(1);

    const httpBlockedFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          promptFeedback: { blockReason: 'PROHIBITED_CONTENT' },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const blockedProvider = new GeminiProvider({
      apiKey: 'AIza_valid_key',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: httpBlockedFetch,
    });

    await expect(
      blockedProvider.openStream({
        systemPrompt: 'test',
        messages: [{ role: 'user', content: 'bloqueado' }],
        temperature: 0.95,
        maxOutputTokens: 350,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: 'UPSTREAM_CONTENT_BLOCKED',
    });
    expect(httpBlockedFetch).toHaveBeenCalledTimes(1);
  });

  it('GeminiProvider handles MODEL_ARMOR finishReason and cancels reader on abort race during stream priming', async () => {
    const encoder = new TextEncoder();
    let armorCanceled = false;
    const armorBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"candidates":[{"finishReason":"MODEL_ARMOR"}]}\n\n'),
        );
        // Intentionally leave stream open to ensure early break cancels the reader
      },
      cancel() {
        armorCanceled = true;
      },
    });

    const armorFetch = vi.fn(async () => {
      return new Response(armorBody, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const armorProvider = new GeminiProvider({
      apiKey: 'AIza_test',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: armorFetch,
    });

    await expect(
      armorProvider.openStream({
        systemPrompt: 'test',
        messages: [{ role: 'user', content: 'hola' }],
        temperature: 0.8,
        maxOutputTokens: 700,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: 'UPSTREAM_CONTENT_BLOCKED',
    });
    expect(armorCanceled).toBe(true);
    expect(armorFetch).toHaveBeenCalledTimes(1);

    // Abort race: signal is aborted right as the first chunk is read
    const raceController = new AbortController();
    let raceStreamCanceled = false;
    const raceBody = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          raceController.abort();
          controller.enqueue(
            encoder.encode(
              'data: {"candidates":[{"content":{"parts":[{"text":"Primer chunk tardío"}]}}]}\n\n',
            ),
          );
        },
        cancel() {
          raceStreamCanceled = true;
        },
      },
      { highWaterMark: 0 },
    );

    const raceFetch = vi.fn(async () => {
      return new Response(raceBody, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const raceProvider = new GeminiProvider({
      apiKey: 'AIza_test',
      model: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: raceFetch,
    });

    await expect(
      raceProvider.openStream({
        systemPrompt: 'test',
        messages: [{ role: 'user', content: 'hola' }],
        temperature: 0.95,
        maxOutputTokens: 350,
        timeoutMs: 5000,
        signal: raceController.signal,
      }),
    ).rejects.toThrow();
    expect(raceStreamCanceled).toBe(true);
    expect(raceFetch).toHaveBeenCalledTimes(1);
  });

  it('loadConfig parses cross-provider fallback env vars and FallbackAIProvider fails over from Gemini to Groq', async () => {
    const encoder = new TextEncoder();
    const groqSse = [
      'data: {"choices":[{"delta":{"reasoning":"razonamiento"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"Atiende Groq "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"en emergencia."}}]}\n\n',
      'data: [DONE]\n\n',
    ].join('');

    const crossCfg = loadConfig({
      AI_PROVIDER: 'gemini',
      AI_API_KEY: 'AIza_primary_secret',
      AI_MODEL: 'gemma-4-31b-it',
      AI_FALLBACK_PROVIDER: 'openai-compatible',
      AI_FALLBACK_API_KEY: 'gsk_fallback_secret',
      AI_FALLBACK_BASE_URL: 'https://api.groq.com/openai/v1/',
      AI_FALLBACK_MODEL: 'openai/gpt-oss-120b',
      AI_PRIMARY_TIMEOUT_MS: '8000',
    });

    expect(crossCfg.aiProvider).toBe('gemini');
    expect(crossCfg.aiModel).toBe('gemma-4-31b-it');
    expect(crossCfg.aiFallbackProvider).toBe('openai-compatible');
    expect(crossCfg.aiFallbackBaseUrl).toBe('https://api.groq.com/openai/v1');
    expect(crossCfg.aiFallbackModel).toBe('openai/gpt-oss-120b');

    const fakeFetch = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      if (target.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            error: { code: 503, message: 'Overloaded', status: 'UNAVAILABLE' },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      expect(target).toBe('https://api.groq.com/openai/v1/chat/completions');
      return new Response(streamFromChunks([encoder.encode(groqSse)]), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const provider = createAIProvider(crossCfg, fakeFetch);
    expect(provider.name).toBe('gemini->openai-compatible');

    let resolvedFallback: unknown = null;
    const stream = await provider.openStream({
      systemPrompt: 'Sos Chat CGT',
      messages: [{ role: 'user', content: 'Hola' }],
      temperature: 0.8,
      maxOutputTokens: 350,
      timeoutMs: 30000,
      signal: new AbortController().signal,
      onResolved: (info) => {
        resolvedFallback = info;
      },
    });

    let out = '';
    for await (const delta of stream) out += delta;

    expect(out).toBe('Atiende Groq en emergencia.');
    expect(fakeFetch).toHaveBeenCalledTimes(4); // 3x Gemini 503 (600ms + 1200ms retries) + 1x Groq
    expect(resolvedFallback).toEqual({
      providerLabel: 'groq:openai/gpt-oss-120b',
      viaFallback: true,
      fallbackFrom: 'gemini:gemma-4-31b-it',
    });

    const calls = (fakeFetch as unknown as ReturnType<typeof vi.fn>).mock.calls;
    const groqBody = JSON.parse(calls[3][1].body as string);
    expect(groqBody.model).toBe('openai/gpt-oss-120b');
    expect(groqBody.reasoning_effort).toBe('low');
    expect(groqBody.max_completion_tokens).toBe(700);
    expect((calls[3][1].headers as Record<string, string>).Authorization).toBe(
      'Bearer gsk_fallback_secret',
    );
  });

  it('cross-provider fallback triggers on primary timeout or missing primary key, and respects safety blocks', async () => {
    const encoder = new TextEncoder();
    const timeoutThenGeminiCfg = loadConfig({
      AI_PROVIDER: 'openai-compatible',
      AI_API_KEY: 'gsk_primary_secret',
      AI_BASE_URL: 'https://api.groq.com/openai/v1',
      AI_MODEL: 'openai/gpt-oss-120b',
      AI_FALLBACK_PROVIDER: 'gemini',
      AI_FALLBACK_API_KEY: 'AIza_fallback_secret',
      AI_FALLBACK_MODEL: 'gemini-3.8-flash',
      AI_PRIMARY_TIMEOUT_MS: '25',
      AI_TIMEOUT_MS: '5000',
    });

    const timeoutFetch = vi.fn(
      (url: string | URL | Request, init?: RequestInit) => {
        const target = String(url);
        if (target.includes('api.groq.com')) {
          return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener(
              'abort',
              () => reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError')),
              { once: true },
            );
          });
        }
        return Promise.resolve(
          new Response(
            streamFromChunks([
              encoder.encode(
                'data: {"candidates":[{"content":{"parts":[{"text":"Respondió el suplente tras timeout"}]}}]}\n\n',
              ),
            ]),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          ),
        );
      },
    ) as unknown as typeof fetch;

    const provider = createAIProvider(timeoutThenGeminiCfg, timeoutFetch);
    const stream = await provider.openStream({
      systemPrompt: 'Sos Chat CGT',
      messages: [{ role: 'user', content: 'Hola' }],
      temperature: 0.8,
      maxOutputTokens: 700,
      timeoutMs: timeoutThenGeminiCfg.aiTimeoutMs,
      signal: new AbortController().signal,
    });

    let out = '';
    for await (const delta of stream) out += delta;
    expect(out).toBe('Respondió el suplente tras timeout');
    expect(timeoutFetch).toHaveBeenCalledTimes(2);

    // Missing primary key still fails over when fallback has its own key
    const noPrimaryKeyCfg = loadConfig({
      AI_PROVIDER: 'openai-compatible',
      AI_MODEL: 'openai/gpt-oss-120b',
      AI_FALLBACK_PROVIDER: 'gemini',
      AI_FALLBACK_API_KEY: 'AIza_fallback_secret',
      AI_FALLBACK_MODEL: 'gemini-3.8-flash',
    });
    const fallbackOnlyFetch = vi.fn(async () => {
      return new Response(
        streamFromChunks([
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"Suplente sin titular"}]}}]}\n\n',
          ),
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      );
    }) as unknown as typeof fetch;

    const providerNoPrimaryKey = createAIProvider(noPrimaryKeyCfg, fallbackOnlyFetch);
    const stream2 = await providerNoPrimaryKey.openStream({
      systemPrompt: 'Sos Chat CGT',
      messages: [{ role: 'user', content: 'Hola' }],
      temperature: 0.8,
      maxOutputTokens: 700,
      timeoutMs: 5000,
      signal: new AbortController().signal,
    });
    let out2 = '';
    for await (const delta of stream2) out2 += delta;
    expect(out2).toBe('Suplente sin titular');
    expect(fallbackOnlyFetch).toHaveBeenCalledTimes(1);

    // Safety block on primary must NOT retry cross-provider fallback
    const geminiPrimaryCfg = loadConfig({
      AI_PROVIDER: 'gemini',
      AI_API_KEY: 'AIza_primary_secret',
      AI_MODEL: 'gemini-3.8-flash',
      AI_FALLBACK_PROVIDER: 'openai-compatible',
      AI_FALLBACK_API_KEY: 'gsk_fallback_secret',
      AI_FALLBACK_MODEL: 'openai/gpt-oss-120b',
    });
    const blockedPrimaryFetch = vi.fn(async () => {
      return new Response(
        streamFromChunks([
          encoder.encode('data: {"promptFeedback":{"blockReason":"SAFETY"}}\n\n'),
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      );
    }) as unknown as typeof fetch;

    const blockedProvider = createAIProvider(geminiPrimaryCfg, blockedPrimaryFetch);
    await expect(
      blockedProvider.openStream({
        systemPrompt: 'Sos Chat CGT',
        messages: [{ role: 'user', content: 'bloqueado' }],
        temperature: 0.8,
        maxOutputTokens: 700,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'UPSTREAM_CONTENT_BLOCKED' });
    expect(blockedPrimaryFetch).toHaveBeenCalledTimes(1);
  });

  it('OpenAICompatibleProvider primes empty streams and cross-provider dual failures sanitize secrets', async () => {
    const encoder = new TextEncoder();
    const emptyOpenAIFetch = vi.fn(async () => {
      return new Response(
        streamFromChunks([encoder.encode('data: [DONE]\n\n')]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      );
    }) as unknown as typeof fetch;

    const openAIProvider = new OpenAICompatibleProvider({
      apiKey: 'gsk_test',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'openai/gpt-oss-120b',
      fetchImpl: emptyOpenAIFetch,
    });

    await expect(
      openAIProvider.openStream({
        systemPrompt: 'test',
        messages: [{ role: 'user', content: 'hola' }],
        temperature: 0.8,
        maxOutputTokens: 700,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ status: 502, code: 'EMPTY_UPSTREAM_RESPONSE' });

    const crossCfg = loadConfig({
      AI_PROVIDER: 'openai-compatible',
      AI_API_KEY: 'gsk_primary_secret',
      AI_MODEL: 'openai/gpt-oss-120b',
      AI_FALLBACK_PROVIDER: 'gemini',
      AI_FALLBACK_API_KEY: 'AIza_fallback_secret',
      AI_FALLBACK_MODEL: 'gemini-3.8-flash',
    });

    const dualBadAuthFetch = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('api.groq.com')) {
        return new Response('Service Unavailable', { status: 503 });
      }
      return new Response('Invalid AIza_fallback_secret', { status: 401 });
    }) as unknown as typeof fetch;

    const dualFailProvider = createAIProvider(crossCfg, dualBadAuthFetch);
    await expect(
      dualFailProvider.openStream({
        systemPrompt: 'test',
        messages: [{ role: 'user', content: 'hola' }],
        temperature: 0.8,
        maxOutputTokens: 700,
        timeoutMs: 5000,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ status: 503, code: 'UPSTREAM_AUTH_ERROR' });
  });
});
