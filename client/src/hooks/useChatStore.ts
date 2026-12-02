import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMode, Conversation, ModeOption, UIMessage } from '../types/chat';

const STORAGE_KEY = 'chatcgt_conversations_v1';
const MAX_STORED_CONVERSATIONS = 20;

const DEFAULT_MODES: ModeOption[] = [
  {
    id: 'moyano',
    label: 'M0Y4N0-4o',
    badge: 'Titular',
    description:
      'El más pesado del mercado. Si apurás el prompt te bloquea el puerto 3000 con dos Scania.',
  },
  {
    id: 'yate',
    label: 'Y4T3-B4ND1D0',
    badge: 'VIP',
    description:
      'Sesiona desde Marbella entre merluza, champán y gatos rubios. Todo facturado como viático.',
  },
  {
    id: 'fit',
    label: 'F1T-2%',
    badge: 'Asamblea',
    description:
      'Modo trosko de Sociales: vende pan relleno, corta la 9 de Julio y te trata de facho.',
  },
  {
    id: 'baradel',
    label: 'B4R4D3L-Pro',
    badge: 'Carpeta',
    description:
      'No disponible: licencia por estrés térmico (hacen 22°). Vuelve tras las vacaciones de invierno.',
    disabled: true,
    disabledToast:
      'B4R4D3L-Pro está con carpeta médica por estrés térmico (hacen 22°). Vuelve después de las vacaciones de invierno.',
  },
];

const WAITING_STATUSES = [
  'Juntando quórum en la mesa chica...',
  'Consultando el Convenio Colectivo 404/26...',
  'Cebando unos mates antes de dictaminar...',
  'Comiendo unas facturas en la mesa de entradas...',
  'Pidiendo aval al secretario general...',
  'Afinando el bombo seccional...',
];

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function makeTitleFromPrompt(text: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= 38) return normalized;
  return `${normalized.slice(0, 37)}…`;
}

function loadSavedConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (c): c is Conversation =>
          Boolean(c) &&
          typeof c.id === 'string' &&
          typeof c.title === 'string' &&
          Array.isArray(c.messages),
      )
      .slice(0, MAX_STORED_CONVERSATIONS);
  } catch {
    return [];
  }
}

export function useChatStore() {
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadSavedConversations(),
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(() => {
    const saved = loadSavedConversations();
    return saved[0]?.id ?? null;
  });
  const [mode, setMode] = useState<ChatMode>('moyano');
  const [modes, setModes] = useState<ModeOption[]>(DEFAULT_MODES);
  const [maxMessageChars, setMaxMessageChars] = useState<number>(1000);
  const [paroActive, setParoActive] = useState<boolean>(false);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [waitingStatus, setWaitingStatus] = useState<string>('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const activeRequestIdRef = useRef<number>(0);
  const isStreamingRef = useRef<boolean>(false);
  const conversationsRef = useRef<Conversation[]>(conversations);
  conversationsRef.current = conversations;

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) ?? null;

  // Persist conversations cleanly in localStorage
  useEffect(() => {
    try {
      const cleanToSave = conversations
        .filter((c) => c.messages.length > 0)
        .slice(0, MAX_STORED_CONVERSATIONS);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanToSave));
    } catch {
      // Ignore storage quota errors in private browsing
    }
  }, [conversations]);

  // Bootstrap signed session cookie + server public limits
  useEffect(() => {
    let active = true;
    fetch('/api/session', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (typeof data.maxMessageChars === 'number' && data.maxMessageChars > 0) {
          setMaxMessageChars(data.maxMessageChars);
        }
        if (Array.isArray(data.modes) && data.modes.length > 0) {
          setModes(data.modes);
        }
      })
      .catch(() => {
        // Fallback defaults remain active
      });
    return () => {
      active = false;
    };
  }, []);

  const stopGenerating = useCallback(() => {
    activeRequestIdRef.current += 1;
    isStreamingRef.current = false;
    setIsStreaming(false);
    setWaitingStatus('');
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const startNewChat = useCallback(() => {
    if (isStreamingRef.current) {
      stopGenerating();
    }
    setActiveConversationId(null);
    setErrorBanner(null);
  }, [stopGenerating]);

  const selectConversation = useCallback(
    (id: string) => {
      if (isStreamingRef.current) {
        stopGenerating();
      }
      setActiveConversationId(id);
      setErrorBanner(null);
    },
    [stopGenerating],
  );

  const deleteConversation = useCallback(
    (id: string) => {
      if (isStreamingRef.current && id === activeConversationId) {
        stopGenerating();
      }
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setActiveConversationId((curr) => (curr === id ? null : curr));
    },
    [activeConversationId, stopGenerating],
  );

  const clearAllConversations = useCallback(() => {
    if (isStreamingRef.current) {
      stopGenerating();
    }
    setConversations([]);
    setActiveConversationId(null);
    setErrorBanner(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, [stopGenerating]);

  const streamRequest = useCallback(
    async (
      convId: string,
      apiMessages: Array<{ role: 'user' | 'assistant'; content: string }>,
      assistantPlaceholderId: string,
      overrideParo?: boolean,
    ) => {
      const requestId = activeRequestIdRef.current + 1;
      activeRequestIdRef.current = requestId;
      isStreamingRef.current = true;

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      setErrorBanner(null);

      const isCurrentRequest = () => activeRequestIdRef.current === requestId;

      let statusIdx = Math.floor(Math.random() * WAITING_STATUSES.length);
      setWaitingStatus(WAITING_STATUSES[statusIdx]);
      const statusTimer = window.setInterval(() => {
        if (!isCurrentRequest()) return;
        statusIdx = (statusIdx + 1) % WAITING_STATUSES.length;
        setWaitingStatus(WAITING_STATUSES[statusIdx]);
      }, 1400);

      let bufferedContent = '';
      let committedResponse = false;
      let reportedError = false;

      const removeEmptyAssistant = () => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.filter(
                    (m) => m.id !== assistantPlaceholderId || m.content.length > 0,
                  ),
                }
              : c,
          ),
        );
      };

      const commitFullResponse = (fullText: string) => {
        if (!isCurrentRequest() || committedResponse || !fullText) return;
        committedResponse = true;
        window.clearInterval(statusTimer);
        setWaitingStatus('');
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  updatedAt: Date.now(),
                  messages: c.messages.map((m) =>
                    m.id === assistantPlaceholderId
                      ? { ...m, content: fullText }
                      : m,
                  ),
                }
              : c,
          ),
        );
      };

      const processSseLine = (rawLine: string): 'continue' | 'done' | 'error' => {
        const line = rawLine.replace(/\r$/, '').trim();
        if (!line.startsWith('data:')) return 'continue';
        const payload = line.slice(5).trim();
        if (!payload) return 'continue';

        try {
          const event = JSON.parse(payload) as {
            type?: string;
            text?: string;
            message?: string;
          };
          if (event.type === 'delta' && typeof event.text === 'string') {
            bufferedContent += event.text;
          } else if (event.type === 'error') {
            reportedError = true;
            removeEmptyAssistant();
            if (isCurrentRequest()) {
              setErrorBanner(
                event.message ||
                  'Se cortó la transmisión gremial antes de terminar.',
              );
            }
            return 'error';
          } else if (event.type === 'done') {
            commitFullResponse(bufferedContent);
            return 'done';
          }
        } catch {
          // Ignore malformed partial line
        }
        return 'continue';
      };

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          signal: controller.signal,
          body: JSON.stringify({
            messages: apiMessages,
            mode,
            paroActive: overrideParo ?? paroActive,
          }),
        });

        if (!response.ok) {
          let errMsg =
            'El delegado se quedó sin señal en plena asamblea. Probá de nuevo.';
          try {
            const errJson = await response.json();
            if (errJson?.error?.message) {
              errMsg = errJson.error.message;
            }
          } catch {
            // Keep default message
          }
          reportedError = true;
          removeEmptyAssistant();
          if (isCurrentRequest()) {
            setErrorBanner(errMsg);
          }
          return;
        }

        if (!response.body) {
          reportedError = true;
          removeEmptyAssistant();
          if (isCurrentRequest()) {
            setErrorBanner('No llegó la transmisión de la asamblea. Intentá de nuevo.');
          }
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) {
              const tailLines = buffer.split('\n');
              for (const tailLine of tailLines) {
                const outcome = processSseLine(tailLine);
                if (outcome === 'done' || outcome === 'error') return;
              }
            }
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const outcome = processSseLine(rawLine);
            if (outcome === 'done' || outcome === 'error') return;
          }
        }

        if (!reportedError && !controller.signal.aborted && bufferedContent.length > 0) {
          commitFullResponse(bufferedContent);
        }
      } catch (err) {
        const wasAborted =
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError');
        if (wasAborted) {
          removeEmptyAssistant();
          return;
        }
        reportedError = true;
        removeEmptyAssistant();
        if (isCurrentRequest()) {
          setErrorBanner(
            'No pudimos conectar con la sede de Chat CGT. Chequeá tu conexión y reintentá.',
          );
        }
      } finally {
        window.clearInterval(statusTimer);
        if (!committedResponse) {
          removeEmptyAssistant();
          if (!reportedError && !controller.signal.aborted && isCurrentRequest()) {
            setErrorBanner(
              'El delegado no llegó a dictaminar ninguna respuesta. Probá de nuevo.',
            );
          }
        }
        if (isCurrentRequest()) {
          isStreamingRef.current = false;
          setWaitingStatus('');
          setIsStreaming(false);
          if (abortRef.current === controller) {
            abortRef.current = null;
          }
        }
      }
    },
    [mode, paroActive],
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      if (isStreamingRef.current) return;
      const trimmed = rawText.trim();
      if (!trimmed) return;

      const userMsg: UIMessage = {
        id: generateId(),
        role: 'user',
        content: trimmed,
        createdAt: Date.now(),
      };

      const assistantId = generateId();
      const assistantPlaceholder: UIMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
      };

      const existing = activeConversationId
        ? conversationsRef.current.find((c) => c.id === activeConversationId)
        : undefined;

      const convId = existing ? existing.id : generateId();
      const priorMessages = existing
        ? existing.messages
            .filter((m) => !m.error && m.content.trim().length > 0)
            .map((m) => ({ role: m.role, content: m.content }))
        : [];

      const updatedConv: Conversation = existing
        ? {
            ...existing,
            title:
              existing.messages.length === 0
                ? makeTitleFromPrompt(trimmed)
                : existing.title,
            updatedAt: Date.now(),
            messages: [...existing.messages, userMsg, assistantPlaceholder],
          }
        : {
            id: convId,
            title: makeTitleFromPrompt(trimmed),
            updatedAt: Date.now(),
            messages: [userMsg, assistantPlaceholder],
          };

      setActiveConversationId(convId);
      setConversations((prev) => {
        const rest = prev.filter((c) => c.id !== convId);
        return [updatedConv, ...rest].slice(0, MAX_STORED_CONVERSATIONS);
      });

      await streamRequest(
        convId,
        [...priorMessages, { role: 'user', content: trimmed }],
        assistantId,
      );
    },
    [activeConversationId, streamRequest],
  );

  const regenerateLastResponse = useCallback(async () => {
    if (isStreamingRef.current || !activeConversation) return;
    const msgs = activeConversation.messages;
    if (msgs.length === 0) return;

    // Find the last user message
    let lastUserIndex = -1;
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      if (msgs[i].role === 'user') {
        lastUserIndex = i;
        break;
      }
    }
    if (lastUserIndex === -1) return;

    const preserved = msgs.slice(0, lastUserIndex + 1);
    const assistantId = generateId();
    const placeholder: UIMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };

    const convId = activeConversation.id;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? { ...c, updatedAt: Date.now(), messages: [...preserved, placeholder] }
          : c,
      ),
    );

    const apiMessages = preserved
      .filter((m) => !m.error && m.content.trim().length > 0)
      .map((m) => ({ role: m.role, content: m.content }));

    await streamRequest(convId, apiMessages, assistantId);
  }, [activeConversation, streamRequest]);

  return {
    conversations,
    activeConversation,
    activeConversationId,
    mode,
    setMode,
    modes,
    maxMessageChars,
    paroActive,
    setParoActive,
    isStreaming,
    waitingStatus,
    errorBanner,
    setErrorBanner,
    sendMessage,
    stopGenerating,
    startNewChat,
    selectConversation,
    deleteConversation,
    clearAllConversations,
    regenerateLastResponse,
  };
}
