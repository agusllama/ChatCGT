import { useEffect } from 'react';
import {
  FileHeart,
  MessageSquare,
  PanelLeftClose,
  Sparkles,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation } from '../types/chat';
import { LogoMark } from './LogoMark';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  isMobileOpen: boolean;
  isDesktopOpen: boolean;
  paroActive: boolean;
  onCloseMobile: () => void;
  onCollapseDesktop: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onClearAll: () => void;
  onOpenCarpeta: () => void;
  onOpenPlanta: () => void;
}

export function Sidebar({
  conversations,
  activeConversationId,
  isMobileOpen,
  isDesktopOpen,
  paroActive,
  onCloseMobile,
  onCollapseDesktop,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onClearAll,
  onOpenCarpeta,
  onOpenPlanta,
}: SidebarProps) {
  useEffect(() => {
    if (!isMobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const content = (
    <div className="flex h-full w-64 flex-col bg-[#171717] text-[#ececec]">
      {/* Header del Sidebar */}
      <div className="flex items-center justify-between px-3 py-3">
        <button
          type="button"
          disabled={paroActive}
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-white hover:bg-[#2a2a2a] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <LogoMark className="h-5 w-5" />
          <span>Chat CGT</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={paroActive}
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className="rounded-lg p-2 text-[#b4b4b4] hover:bg-[#2a2a2a] hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title="Nueva asamblea"
            aria-label="Nueva asamblea"
          >
            <SquarePen className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onCollapseDesktop}
            className="hidden md:inline-flex rounded-lg p-2 text-[#b4b4b4] hover:bg-[#2a2a2a] hover:text-white transition-colors"
            title="Ocultar barra lateral"
            aria-label="Ocultar barra lateral"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="inline-flex md:hidden rounded-lg p-2 text-[#b4b4b4] hover:bg-[#2a2a2a] hover:text-white transition-colors"
            aria-label="Cerrar menú"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {/* Botón Nueva Asamblea */}
        <button
          type="button"
          disabled={paroActive}
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="mb-3 flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-[#212121] px-3 py-2 text-left text-sm font-medium text-white hover:bg-[#2a2a2a] transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <SquarePen className="h-4 w-4 text-sky-400" />
          <span>Nueva asamblea</span>
        </button>

        {/* Secretaría Gremial (acciones humorísticas) */}
        <div className="mb-4">
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8e8e8e]">
            Secretaría Gremial
          </div>
          <div className="space-y-1">
            <button
              type="button"
              disabled={paroActive}
              onClick={() => {
                onOpenCarpeta();
                onCloseMobile();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#d4d4d4] hover:bg-[#262626] hover:text-white transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <FileHeart className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Pedir Carpeta Médica</span>
            </button>
          </div>
        </div>

        {/* Historial local */}
        <div>
          <div className="flex items-center justify-between px-2.5 pb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8e8e8e]">
              Actas recientes
            </span>
            {conversations.length > 1 && (
              <button
                type="button"
                disabled={paroActive}
                onClick={onClearAll}
                className="text-[11px] text-[#8e8e8e] hover:text-rose-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Limpiar
              </button>
            )}
          </div>

          {conversations.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-[#737373]">
              Todavía no labraste ningún acta.
            </p>
          ) : (
            <div className="space-y-0.5">
              {conversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                return (
                  <div
                    key={conv.id}
                    className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                      isActive
                        ? 'bg-[#2a2a2a] text-white'
                        : 'text-[#cfcfcf] hover:bg-[#232323] hover:text-white'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={paroActive}
                      onClick={() => {
                        onSelectConversation(conv.id);
                        onCloseMobile();
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#8e8e8e]" />
                      <span className="truncate">{conv.title}</span>
                    </button>
                    <button
                      type="button"
                      disabled={paroActive}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteConversation(conv.id);
                      }}
                      className="ml-1 shrink-0 rounded p-1 text-[#8e8e8e] opacity-70 hover:bg-white/10 hover:text-rose-400 md:opacity-0 md:group-hover:opacity-100 transition-opacity disabled:opacity-30 disabled:cursor-not-allowed"
                      title="Archivar acta"
                      aria-label="Eliminar conversación"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer estilo ChatGPT Upgrade + Perfil */}
      <div className="border-t border-white/10 p-2.5 space-y-1.5">
        <button
          type="button"
          disabled={paroActive}
          onClick={() => {
            onOpenPlanta();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-[#262626] transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/15 text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-white">
              Pasarse a Planta Permanente
            </div>
            <div className="truncate text-[11px] text-[#8e8e8e]">
              Carpetas médicas y chori prioritario
            </div>
          </div>
        </button>

        <div className="flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs text-[#b4b4b4]">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-600 text-[11px] font-bold text-white">
            AF
          </div>
          <div className="min-w-0">
            <div className="truncate font-medium text-[#ececec]">Afiliado #00404</div>
            <div className="truncate text-[11px] text-[#8e8e8e]">Turno Mañana</div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        aria-hidden={!isDesktopOpen}
        className={`relative z-20 hidden md:block shrink-0 border-r border-white/10 transition-all duration-200 overflow-hidden ${
          isDesktopOpen ? 'w-64 visible' : 'w-0 border-r-0 invisible'
        }`}
      >
        {content}
      </aside>

      {/* Mobile slide-over drawer */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menú lateral de Chat CGT"
        >
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-50 h-full shadow-2xl">{content}</div>
        </div>
      )}
    </>
  );
}
