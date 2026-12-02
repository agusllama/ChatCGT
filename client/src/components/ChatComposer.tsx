import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp, Lock, Square } from 'lucide-react';

interface ChatComposerProps {
  isStreaming: boolean;
  maxMessageChars: number;
  paroActive: boolean;
  remainingSeconds?: number;
  onSend: (text: string) => void;
  onStop: () => void;
}

export function ChatComposer({
  isStreaming,
  maxMessageChars,
  paroActive,
  remainingSeconds = 50,
  onSend,
  onStop,
}: ChatComposerProps) {
  const [text, setText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const trimmedLen = text.trim().length;
  const isTooLong = trimmedLen > maxMessageChars;
  const showCounter = trimmedLen > Math.floor(maxMessageChars * 0.72);
  const canSend = !isStreaming && !paroActive && trimmedLen > 0 && !isTooLong;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, 160);
    el.style.height = `${Math.max(nextHeight, 24)}px`;
  }, [text]);

  const submitMessage = () => {
    if (!canSend || paroActive) return;
    const toSend = text;
    setText('');
    onSend(toSend);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (paroActive) return;
    if (isStreaming) {
      onStop();
      return;
    }
    submitMessage();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (paroActive) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!isStreaming) {
        submitMessage();
      }
    }
  };

  return (
    <div className="relative z-20 w-full shrink-0 bg-gradient-to-t from-[#161616]/85 via-[#212121]/45 to-transparent px-3 pb-3 pt-2 sm:px-4 sm:pb-4">
      <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
        <div
          className={`flex flex-col rounded-3xl border px-3.5 py-2.5 shadow-xl backdrop-blur-md transition-colors ${
            paroActive
              ? 'border-amber-500/35 bg-[#232323]/90 opacity-75 cursor-not-allowed'
              : isTooLong
                ? 'border-rose-500/70 bg-[#2f2f2f]/90'
                : 'border-white/15 bg-[#2f2f2f]/90 focus-within:border-white/30'
          }`}
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            disabled={paroActive}
            onChange={(e) => {
              if (!paroActive) setText(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              paroActive
                ? `PARO GENERAL EN CURSO (${remainingSeconds}s) — No se reciben preguntas ni consultas...`
                : 'Mandale tu consulta a Chat CGT...'
            }
            aria-label="Escribí tu mensaje para Chat CGT"
            className="max-h-40 w-full resize-none bg-transparent px-1 py-1 text-base sm:text-[0.95rem] leading-6 text-[#ececec] placeholder-[#8e8e8e] focus:outline-none disabled:cursor-not-allowed disabled:placeholder-amber-200/70"
          />

          <div className="mt-1.5 flex items-center justify-between gap-2 pl-1">
            <div className="flex items-center gap-2 text-[11px] text-[#8e8e8e]">
              <span className="hidden sm:inline">
                {paroActive
                  ? 'Ventanilla cerrada por medida de fuerza sindical'
                  : 'Enter para enviar · Shift+Enter para salto de línea'}
              </span>
              {showCounter && (
                <span
                  className={`font-mono ${
                    isTooLong ? 'text-rose-400 font-semibold' : 'text-amber-300'
                  }`}
                >
                  {trimmedLen}/{maxMessageChars}
                </span>
              )}
            </div>

            {paroActive ? (
              <button
                type="button"
                disabled
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-500/25 text-amber-300 cursor-not-allowed"
                title="Consultas bloqueadas durante el paro general"
                aria-label="Consultas bloqueadas durante el paro general"
              >
                <Lock className="h-3.5 w-3.5" />
              </button>
            ) : isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-black transition-transform hover:bg-white/90 active:scale-95"
                title="Detener respuesta"
                aria-label="Detener respuesta"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${
                  canSend
                    ? 'bg-white text-black hover:bg-white/90 active:scale-95'
                    : 'bg-[#424242] text-[#212121] cursor-not-allowed'
                }`}
                title="Enviar consulta"
                aria-label="Enviar consulta"
              >
                <ArrowUp className="h-4 w-4 stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>
      </form>

      <p className="mx-auto mt-2 max-w-2xl text-center text-[11px] leading-snug text-[#8e8e8e]">
        Chat CGT puede cometer errores o declararse en asamblea permanente. Verificá la
        info con tu delegado gremial.
      </p>
    </div>
  );
}
