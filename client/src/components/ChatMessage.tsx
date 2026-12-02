import { isValidElement, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, Flag, RotateCcw } from 'lucide-react';
import type { UIMessage } from '../types/chat';
import { copyTextToClipboard } from '../utils/clipboard';
import { LogoMark } from './LogoMark';

interface ChatMessageProps {
  message: UIMessage;
  isStreamingThis: boolean;
  waitingStatus?: string;
  isLastAssistant: boolean;
  paroActive?: boolean;
  onRegenerate?: () => void;
  onImpugnar?: () => void;
}

function extractTextFromNode(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractTextFromNode).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractTextFromNode(node.props.children);
  }
  return '';
}

function CodePreBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);

  let language = 'código';
  if (isValidElement<{ className?: string }>(children)) {
    const match = /language-([a-zA-Z0-9_-]+)/.exec(children.props.className ?? '');
    if (match?.[1]) {
      language = match[1];
    }
  }

  const rawCode = extractTextFromNode(children).replace(/\n$/, '');

  const handleCopyCode = async () => {
    const ok = await copyTextToClipboard(rawCode);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/10 bg-[#141414]">
      <div className="flex items-center justify-between border-b border-white/10 bg-[#1d1d1d] px-3.5 py-1.5 text-[11px] text-[#b4b4b4]">
        <span className="font-mono lowercase">{language}</span>
        <button
          type="button"
          onClick={handleCopyCode}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[#b4b4b4] hover:bg-white/10 hover:text-white transition-colors"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span>Copiado</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copiar</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-xs leading-relaxed text-[#ececec]">
        {children}
      </pre>
    </div>
  );
}

export function ChatMessage({
  message,
  isStreamingThis,
  waitingStatus,
  isLastAssistant,
  paroActive = false,
  onRegenerate,
  onImpugnar,
}: ChatMessageProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyMessage = async () => {
    const ok = await copyTextToClipboard(message.content);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  if (message.role === 'user') {
    return (
      <div className="mx-auto flex w-full max-w-3xl justify-end px-4 py-2.5 animate-fadeSlideIn">
        <div className="max-w-[85%] sm:max-w-[75%] rounded-3xl border border-white/10 bg-[#2f2f2f]/90 px-4 py-2.5 text-[0.95rem] leading-relaxed text-[#ececec] shadow-md backdrop-blur-sm whitespace-pre-wrap break-words">
          {message.content}
        </div>
      </div>
    );
  }

  const isWaitingFirstChunk = isStreamingThis && message.content.length === 0;

  return (
    <div className="mx-auto flex w-full max-w-3xl items-start gap-3 sm:gap-4 px-4 py-3 animate-fadeSlideIn">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#1b1b1b]/95 shadow">
        <LogoMark className="h-6 w-6" />
      </div>

      <div className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-[#1a1a1a]/80 px-4 py-3 shadow-sm backdrop-blur-sm">
        {isWaitingFirstChunk ? (
          <div className="flex items-center gap-2.5 py-1.5 text-sm text-[#b4b4b4]">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-amber-400 animate-ping" />
            <span>{waitingStatus || 'Juntando quórum en la mesa chica...'}</span>
          </div>
        ) : (
          <div className="chat-markdown">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                pre: ({ children }) => <CodePreBlock>{children}</CodePreBlock>,
                a: ({ href, children }) => (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
            {isStreamingThis && <span className="streaming-cursor" aria-hidden="true" />}
          </div>
        )}

        {!isStreamingThis && message.content.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1 text-[#8e8e8e]">
            <button
              type="button"
              onClick={handleCopyMessage}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-white/10 hover:text-[#ececec] transition-colors"
              title="Copiar acta"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Copiar</span>
                </>
              )}
            </button>

            {isLastAssistant && onRegenerate && (
              <button
                type="button"
                disabled={paroActive}
                onClick={onRegenerate}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-white/10 hover:text-[#ececec] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                title={paroActive ? 'Bloqueado durante el paro general' : 'Pedir revisión gremial'}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Revisión</span>
              </button>
            )}

            {onImpugnar && (
              <button
                type="button"
                disabled={paroActive}
                onClick={onImpugnar}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-white/10 hover:text-amber-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                title={paroActive ? 'Bloqueado durante el paro general' : 'Impugnar en asamblea'}
              >
                <Flag className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Impugnar</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
