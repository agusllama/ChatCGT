import { z } from 'zod';
import {
  ACTIVE_CHAT_MODES,
  DEFAULT_CHAT_MODE,
  type ChatMode,
} from '../prompts/modes.js';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface SanitizedChatInput {
  messages: ChatMessage[];
  mode: ChatMode;
  paroActive: boolean;
}

export class InputValidationError extends Error {
  public readonly status = 400;
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'InputValidationError';
    this.code = code;
  }
}

const rawMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string(),
});

const rawChatPayloadSchema = z.object({
  messages: z.array(rawMessageSchema).min(1).max(100),
  mode: z.enum(ACTIVE_CHAT_MODES).optional().default(DEFAULT_CHAT_MODE),
  paroActive: z.boolean().optional().default(false),
});

function sanitizeText(input: string): string {
  return input.replace(/\u0000/g, '').trim();
}

export const MAX_SAFE_HISTORY_MESSAGES = 6;
export const MAX_SAFE_HISTORY_CHARS = 2000;

export function validateAndTrimChatPayload(
  rawBody: unknown,
  limits: {
    maxMessageChars: number;
    maxHistoryMessages: number;
    maxHistoryChars: number;
  },
): SanitizedChatInput {
  const effectiveMaxHistoryMessages = Math.min(
    limits.maxHistoryMessages,
    MAX_SAFE_HISTORY_MESSAGES,
  );
  const effectiveMaxHistoryChars = Math.min(
    limits.maxHistoryChars,
    MAX_SAFE_HISTORY_CHARS,
  );

  const parsed = rawChatPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new InputValidationError(
      'INVALID_PAYLOAD',
      'El formulario gremial vino mal completado. Verificá los datos e intentá de nuevo.',
    );
  }

  const { messages: rawMessages, mode, paroActive } = parsed.data;
  const lastRaw = rawMessages[rawMessages.length - 1];
  if (lastRaw.role !== 'user') {
    throw new InputValidationError(
      'LAST_MESSAGE_MUST_BE_USER',
      'El último mensaje del expediente tiene que ser tuyo, compañero.',
    );
  }

  const latestContent = sanitizeText(lastRaw.content);
  if (latestContent.length === 0) {
    throw new InputValidationError(
      'EMPTY_MESSAGE',
      'Che compañero, mandaste el telegrama en blanco. Escribí algo antes de pedir asamblea.',
    );
  }

  if (latestContent.length > limits.maxMessageChars) {
    throw new InputValidationError(
      'MESSAGE_TOO_LONG',
      `Ese reclamo supera los ${limits.maxMessageChars} caracteres permitidos por el Convenio Colectivo. Resumilo un toque.`,
    );
  }

  // Keep only valid non-empty prior history messages, trimmed from newest backwards
  const priorRaw = rawMessages.slice(0, -1);
  const perHistoryCap = Math.max(limits.maxMessageChars * 2, 1600);
  const selectedHistory: ChatMessage[] = [];
  let charBudgetUsed = 0;

  for (let i = priorRaw.length - 1; i >= 0; i -= 1) {
    if (selectedHistory.length >= effectiveMaxHistoryMessages) {
      break;
    }

    const cleaned = sanitizeText(priorRaw[i].content);
    if (!cleaned) continue;

    const clamped =
      cleaned.length > perHistoryCap
        ? `${cleaned.slice(0, perHistoryCap - 1)}…`
        : cleaned;

    if (charBudgetUsed + clamped.length > effectiveMaxHistoryChars) {
      if (selectedHistory.length === 0 && effectiveMaxHistoryChars > 60) {
        const sliceLen = Math.min(clamped.length, effectiveMaxHistoryChars);
        selectedHistory.unshift({
          role: priorRaw[i].role,
          content: clamped.slice(0, sliceLen),
        });
      }
      break;
    }

    charBudgetUsed += clamped.length;
    selectedHistory.unshift({
      role: priorRaw[i].role,
      content: clamped,
    });
  }

  // Never start history with an orphaned assistant turn after trimming
  while (selectedHistory.length > 0 && selectedHistory[0].role === 'assistant') {
    selectedHistory.shift();
  }

  return {
    messages: [...selectedHistory, { role: 'user', content: latestContent }],
    mode,
    paroActive,
  };
}
