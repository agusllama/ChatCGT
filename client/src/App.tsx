import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Drum,
  Menu,
  PanelLeftOpen,
  RotateCcw,
  SquarePen,
  TrendingUp,
  X,
} from 'lucide-react';
import { ChatComposer } from './components/ChatComposer';
import { ChatMessage } from './components/ChatMessage';
import { CgtBackdrop } from './components/CgtBackdrop';
import { LogoMark } from './components/LogoMark';
import { ParoOverlay } from './components/ParoOverlay';
import { PlantaModal } from './components/PlantaModal';
import { Sidebar } from './components/Sidebar';
import { Toast } from './components/Toast';
import { WelcomeScreen } from './components/WelcomeScreen';
import { useBomboSound } from './hooks/useBomboSound';
import { useChatStore } from './hooks/useChatStore';

const PRODUCTIVITY_BACKLASH_QUOTES = [
  '¡No vamos a permitir este ajuste ni esta explotación patronal! ¡Se declara PARO GENERAL!',
  '¿Aumentar la productividad? ¡Ni en pedo, compañero! No vamos a permitir el ajuste: ¡PARO GENERAL YA!',
  '¡Basta de ajuste y flexibilización! La Comisión Directiva declara PARO GENERAL con bombos y redoblantes.',
];

export function App() {
  const {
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
  } = useChatStore();

  const { startParoAudio, remainingSeconds } = useBomboSound();

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true);
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const [plantaModalType, setPlantaModalType] = useState<'planta' | 'carpeta' | null>(
    null,
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef<boolean>(true);
  const modelDropdownRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3600);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Close model dropdown on outside click
  useEffect(() => {
    if (!isModelMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        modelDropdownRef.current &&
        !modelDropdownRef.current.contains(e.target as Node)
      ) {
        setIsModelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isModelMenuOpen]);

  // Keep scrolled to bottom while streaming only if user hasn't scrolled up
  const messages = activeConversation?.messages ?? [];
  const lastMessageContent = messages[messages.length - 1]?.content ?? '';
  const canRetryPendingUser =
    !isStreaming &&
    messages.length > 0 &&
    messages[messages.length - 1]?.role === 'user';

  useEffect(() => {
    shouldAutoScrollRef.current = true;
  }, [activeConversationId]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (messages.length === 0) {
      el.scrollTop = 0;
      return;
    }
    if (shouldAutoScrollRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, lastMessageContent, activeConversationId]);

  const handleChatScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldAutoScrollRef.current = distanceFromBottom < 120;
  };

  const handleSendMessage = (text: string) => {
    if (paroActive) return;
    shouldAutoScrollRef.current = true;
    void sendMessage(text);
  };

  const handleRegenerate = () => {
    if (paroActive) return;
    shouldAutoScrollRef.current = true;
    void regenerateLastResponse();
  };

  const currentMode =
    modes.find((m) => m.id === mode && !m.disabled) ??
    modes.find((m) => !m.disabled) ??
    modes[0];

  const handleStartParo = () => {
    if (paroActive) return;

    if (isStreaming) {
      stopGenerating();
    }
    setIsModelMenuOpen(false);
    setPlantaModalType(null);
    setParoActive(true);

    const quote =
      PRODUCTIVITY_BACKLASH_QUOTES[
        Math.floor(Math.random() * PRODUCTIVITY_BACKLASH_QUOTES.length)
      ];
    showToast(quote);

    startParoAudio(() => {
      setParoActive(false);
      showToast(
        'Terminaron los bombos y redoblantes. Se levanta el paro general: ya podés volver a preguntar.',
      );
    });
  };

  // Identify last assistant message index for regenerate button
  let lastAssistantId: string | null = null;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'assistant') {
      lastAssistantId = messages[i].id;
      break;
    }
  }

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#212121] text-[#ececec]">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        isMobileOpen={isMobileSidebarOpen}
        isDesktopOpen={isDesktopSidebarOpen}
        paroActive={paroActive}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onCollapseDesktop={() => setIsDesktopSidebarOpen(false)}
        onNewChat={() => {
          if (!paroActive) startNewChat();
        }}
        onSelectConversation={(id) => {
          if (!paroActive) selectConversation(id);
        }}
        onDeleteConversation={(id) => {
          if (!paroActive) deleteConversation(id);
        }}
        onClearAll={() => {
          if (!paroActive) clearAllConversations();
        }}
        onOpenCarpeta={() => {
          if (!paroActive) setPlantaModalType('carpeta');
        }}
        onOpenPlanta={() => {
          if (!paroActive) setPlantaModalType('planta');
        }}
      />

      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#212121]">
        {/* Fondo estético: bandera argentina en diagonal y silueta negra en primera línea */}
        <CgtBackdrop />

        {/* Top Header */}
        <header className="relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-[#1a1a1a]/80 px-3 backdrop-blur-md sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="inline-flex md:hidden h-9 w-9 items-center justify-center rounded-lg text-[#b4b4b4] hover:bg-[#2f2f2f] hover:text-white"
              aria-label="Abrir menú"
            >
              <Menu className="h-5 w-5" />
            </button>

            {!isDesktopSidebarOpen && (
              <button
                type="button"
                onClick={() => setIsDesktopSidebarOpen(true)}
                className="hidden md:inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#b4b4b4] hover:bg-[#2f2f2f] hover:text-white"
                title="Mostrar barra lateral"
                aria-label="Mostrar barra lateral"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}

            <LogoMark className="h-7 w-7 shrink-0 drop-shadow" />

            {/* Selector estilo ChatGPT 4o */}
            <div className="relative" ref={modelDropdownRef}>
              <button
                type="button"
                disabled={paroActive}
                onClick={() => setIsModelMenuOpen((prev) => !prev)}
                className="flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm sm:text-base font-semibold text-[#ececec] hover:bg-[#2f2f2f]/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="truncate max-w-[155px] sm:max-w-none">
                  {currentMode?.label ?? 'Chat CGT'}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-[#8e8e8e]" />
              </button>

              {isModelMenuOpen && !paroActive && (
                <div className="absolute left-0 top-full z-30 mt-1.5 w-80 rounded-2xl border border-white/15 bg-[#2a2a2a] p-1.5 shadow-2xl animate-fadeSlideIn">
                  {modes.map((opt, idx) => {
                    const isDisabled = Boolean(opt.disabled);
                    const selected = !isDisabled && opt.id === mode;
                    const showDividerBefore =
                      isDisabled && idx > 0 && !modes[idx - 1]?.disabled;

                    const badgeStyle = isDisabled
                      ? 'bg-white/5 text-[#8e8e8e]'
                      : opt.id === 'yate'
                        ? 'bg-amber-500/20 text-amber-300'
                        : opt.id === 'fit'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-sky-500/20 text-sky-300';

                    return (
                      <div key={opt.id}>
                        {showDividerBefore && (
                          <div className="my-1 border-t border-white/10" />
                        )}
                        <button
                          type="button"
                          aria-disabled={isDisabled}
                          onClick={() => {
                            if (isDisabled) {
                              setIsModelMenuOpen(false);
                              showToast(
                                opt.disabledToast ??
                                  `${opt.label} no está disponible en este momento.`,
                              );
                              return;
                            }
                            setMode(opt.id as typeof mode);
                            setIsModelMenuOpen(false);
                          }}
                          className={`flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition-colors ${
                            isDisabled
                              ? 'text-[#8e8e8e] hover:bg-white/5 opacity-75 cursor-not-allowed'
                              : selected
                                ? 'bg-white/10'
                                : 'hover:bg-white/5'
                          }`}
                        >
                          <div>
                            <div
                              className={`flex items-center gap-2 text-xs font-semibold ${
                                isDisabled ? 'text-[#a3a3a3]' : 'text-white'
                              }`}
                            >
                              <span>{opt.label}</span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${badgeStyle}`}
                              >
                                {opt.badge}
                              </span>
                            </div>
                            <p
                              className={`mt-0.5 text-[11px] leading-snug ${
                                isDisabled ? 'text-[#8e8e8e]' : 'text-[#b4b4b4]'
                              }`}
                            >
                              {opt.description}
                            </p>
                          </div>
                          {selected && (
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={paroActive}
              onClick={handleStartParo}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                paroActive
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-200 cursor-not-allowed'
                  : 'border-white/10 bg-[#2a2a2a] text-[#d4d4d4] hover:bg-[#333333] hover:text-white'
              }`}
              title={
                paroActive
                  ? 'Paro general obligatorio en curso: no se puede levantar'
                  : 'Intentar aumentar la productividad'
              }
            >
              {paroActive ? (
                <Drum className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span className="hidden xs:inline tabular-nums">
                {paroActive
                  ? `Paro obligatorio · ${remainingSeconds}s`
                  : 'Aumentar la productividad'}
              </span>
            </button>

            <button
              type="button"
              disabled={paroActive}
              onClick={() => {
                if (!paroActive) startNewChat();
              }}
              className="inline-flex md:hidden h-9 w-9 items-center justify-center rounded-lg text-[#b4b4b4] hover:bg-[#2f2f2f] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
              title="Nueva asamblea"
              aria-label="Nueva asamblea"
            >
              <SquarePen className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Chat Area */}
        <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            ref={scrollContainerRef}
            onScroll={handleChatScroll}
            className="flex flex-1 flex-col overflow-y-auto"
          >
            {messages.length === 0 ? (
              <WelcomeScreen
                paroActive={paroActive}
                remainingSeconds={remainingSeconds}
                onSelectPrompt={handleSendMessage}
              />
            ) : (
              <div className="flex-1 py-4 pb-6">
                {messages.map((msg) => {
                  const isLast = msg.id === messages[messages.length - 1]?.id;
                  const isStreamingThis =
                    isStreaming && isLast && msg.role === 'assistant';
                  return (
                    <ChatMessage
                      key={msg.id}
                      message={msg}
                      isStreamingThis={isStreamingThis}
                      waitingStatus={isStreamingThis ? waitingStatus : undefined}
                      isLastAssistant={msg.id === lastAssistantId}
                      paroActive={paroActive}
                      onRegenerate={handleRegenerate}
                      onImpugnar={() => {
                        if (!paroActive) {
                          showToast(
                            'Impugnación recibida. Quedó archivada en el cajón del delegado.',
                          );
                        }
                      }}
                    />
                  );
                })}

                {canRetryPendingUser && (
                  <div className="mx-auto flex w-full max-w-3xl justify-end px-4 pt-1">
                    <button
                      type="button"
                      disabled={paroActive}
                      onClick={handleRegenerate}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#2a2a2a] px-3 py-1 text-xs font-medium text-[#ececec] hover:bg-[#343434] transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reintentar consulta</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {paroActive && <ParoOverlay remainingSeconds={remainingSeconds} />}
        </div>

        {/* Error banner */}
        {errorBanner && (
          <div className="relative z-20 mx-auto mb-2 w-full max-w-3xl px-3 sm:px-4">
            <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 animate-fadeSlideIn">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{errorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="rounded p-0.5 text-rose-300 hover:bg-rose-500/20"
                aria-label="Cerrar error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Composer */}
        <ChatComposer
          isStreaming={isStreaming}
          maxMessageChars={maxMessageChars}
          paroActive={paroActive}
          remainingSeconds={remainingSeconds}
          onSend={handleSendMessage}
          onStop={stopGenerating}
        />
      </main>

      <PlantaModal
        modalType={plantaModalType}
        onClose={() => setPlantaModalType(null)}
        onConfirmMock={(msg) => showToast(msg)}
      />

      <Toast message={toastMessage} onClose={() => setToastMessage(null)} />
    </div>
  );
}

export default App;
