import { X } from 'lucide-react';

interface ToastProps {
  message: string | null;
  onClose: () => void;
}

export function Toast({ message, onClose }: ToastProps) {
  if (!message) return null;

  return (
    <div className="pointer-events-none fixed top-16 right-4 z-[60] w-[calc(100%-2rem)] max-w-md">
      <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-[#252525]/95 px-4 py-2.5 text-xs text-[#ececec] shadow-2xl backdrop-blur-md animate-fadeSlideIn">
        <span>{message}</span>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded p-1 text-[#b4b4b4] hover:bg-white/10 hover:text-white"
          aria-label="Cerrar notificación"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
