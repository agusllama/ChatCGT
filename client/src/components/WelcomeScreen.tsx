import { useMemo } from 'react';
import { Briefcase, Drum, FileCheck2, Utensils } from 'lucide-react';
import { LogoMark } from './LogoMark';

interface WelcomeScreenProps {
  paroActive?: boolean;
  remainingSeconds?: number;
  onSelectPrompt: (prompt: string) => void;
}

const GREETINGS = [
  '¿Qué trámite querés resolver hoy?',
  '¿En qué te asesora la Comisión Directiva?',
  'Tirame la consulta antes de que arranque el paro.',
];

const SUGGESTION_CHIPS = [
  {
    icon: Briefcase,
    iconColor: 'text-sky-400',
    title: 'Paritarias y aumento',
    subtitle: 'cuando el jefe paga con pizza y camiseta',
    prompt:
      'Mi jefe me quiere pagar horas extra con pizza en vez de dar aumento salarial. ¿Cómo encaro la paritaria?',
  },
  {
    icon: Drum,
    iconColor: 'text-amber-400',
    title: 'Armar un piquete',
    subtitle: 'logística de bombos, gomas y choripanes',
    prompt:
      'Tenemos que armar un piquete mañana a las 7 AM en la puerta de la fábrica. ¿Cuántos bombos y choris necesito?',
  },
  {
    icon: FileCheck2,
    iconColor: 'text-emerald-400',
    title: 'Justificar el lunes',
    subtitle: 'carpeta médica trucha según convenio',
    prompt:
      'No tengo ganas de ir a laburar el lunes. ¿Qué artículo del convenio colectivo invoco para clavarme licencia?',
  },
  {
    icon: Utensils,
    iconColor: 'text-rose-400',
    title: 'Olla popular y guiso',
    subtitle: 'para aguantar el acampe hasta cobrar',
    prompt:
      'Tirame una receta barata, rendidora y rápida para bancar la olla popular en la puerta hasta cobrar el aguinaldo.',
  },
];

export function WelcomeScreen({
  paroActive = false,
  remainingSeconds = 50,
  onSelectPrompt,
}: WelcomeScreenProps) {
  const greeting = useMemo(
    () => GREETINGS[Math.floor(Math.random() * GREETINGS.length)],
    [],
  );

  return (
    <div className="flex flex-1 flex-col px-4 pt-2 pb-14 sm:pb-20 text-center">
      <div className="my-auto mx-auto flex w-full max-w-2xl flex-col items-center">
        <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-sky-400/25 bg-[#1b1b1b]/80 px-3 py-1 text-[11px] font-medium tracking-wide text-sky-300 backdrop-blur-md shadow">
          <span className="h-1.5 w-1.5 rounded-full bg-[#74ACDF]" />
          <span>Confederación General del Trabajo · República Argentina</span>
        </div>

        <div className="mb-2.5 flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-[#191919]/85 p-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-md sm:h-20 sm:w-20">
          <LogoMark detailed className="h-full w-full" />
        </div>

        <h1 className="max-w-xl text-2xl font-semibold tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)] sm:text-3xl">
          {paroActive ? 'Sede cerrada por paro general' : greeting}
        </h1>
        <p className="mt-1.5 max-w-md text-xs text-[#b8b8b8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)] sm:text-sm">
          {paroActive
            ? `No se reciben preguntas hasta que terminen los bombos (${remainingSeconds}s).`
            : 'Atendido en vivo por delegados en asamblea permanente. Preguntá lo que sea.'}
        </p>

        <div className="mt-4 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
          {SUGGESTION_CHIPS.map((chip) => {
            const Icon = chip.icon;
            return (
              <button
                key={chip.title}
                type="button"
                disabled={paroActive}
                onClick={() => {
                  if (!paroActive) onSelectPrompt(chip.prompt);
                }}
                className={`group flex items-start gap-3 rounded-2xl border p-3.5 text-left shadow-lg backdrop-blur-md transition-all ${
                  paroActive
                    ? 'border-white/5 bg-[#202020]/70 opacity-45 cursor-not-allowed'
                    : 'border-white/15 bg-[#252525]/85 hover:border-white/25 hover:bg-[#2f2f2f]/95 active:scale-[0.99]'
                }`}
              >
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${chip.iconColor}`} />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#ececec] group-hover:text-white">
                    {chip.title}
                  </div>
                  <div className="mt-0.5 text-xs text-[#8e8e8e]">{chip.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
