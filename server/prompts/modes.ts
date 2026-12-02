export const ACTIVE_CHAT_MODES = ['moyano', 'yate', 'fit'] as const;

export type ChatMode = (typeof ACTIVE_CHAT_MODES)[number];
export type ChatModeOptionId = ChatMode | 'baradel';

export const DEFAULT_CHAT_MODE: ChatMode = 'moyano';

export interface ChatModeOption {
  id: ChatModeOptionId;
  label: string;
  badge: string;
  description: string;
  disabled?: boolean;
  disabledToast?: string;
}

export const CHAT_MODE_OPTIONS: ReadonlyArray<ChatModeOption> = [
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
