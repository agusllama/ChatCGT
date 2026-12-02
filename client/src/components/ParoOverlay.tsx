import { useEffect, useState } from 'react';
import { Drum, Eye } from 'lucide-react';

interface ParoOverlayProps {
  remainingSeconds: number;
}

const MARCHA_SLIDES = [
  {
    src: '/paro-marcha-1.jpg',
    alt: 'Columna gremial con bombos y banderas marchando por la avenida',
    volanta: 'ÚLTIMO MOMENTO',
    location: 'MÓVIL EN VIVO · AV. DE MAYO',
    headline: 'CORTARON LAS CALLES: PARO GENERAL DE LA CGT',
    subheadline:
      'Intentaron aumentar la productividad y las columnas sindicales coparon la avenida con bombos.',
  },
  {
    src: '/paro-marcha-4.jpg',
    alt: 'Multitud sindical cortando la Avenida 9 de Julio frente al Obelisco con bombos y banderas',
    volanta: 'CAOS DE TRÁNSITO',
    location: 'MÓVIL EN VIVO · AV. 9 DE JULIO Y OBELISCO',
    headline: 'CORTE TOTAL EN LA 9 DE JULIO CON BOMBOS Y BANDERAS',
    subheadline:
      'Miles de afiliados bloquearon todos los carriles frente al Obelisco en repudio al ajuste.',
  },
  {
    src: '/paro-marcha-2.jpg',
    alt: 'Movilización gremial frente a la sede sindical con banderas',
    volanta: 'ALERTA GREMIAL',
    location: 'MÓVIL EN VIVO · SEDE SINDICAL',
    headline: 'PIQUETE TOTAL EN LA PUERTA: NO SE ATIENDE HOY',
    subheadline:
      'Gremios en asamblea permanente bloquean los accesos hasta nuevo aviso.',
  },
  {
    src: '/paro-marcha-5.jpg',
    alt: 'Delegados con mate haciendo choripanes y olla popular en medio de la avenida cortada',
    volanta: 'EN DIRECTO',
    location: 'MÓVIL EN VIVO · CORTE Y OLLA POPULAR',
    headline: 'PARRILLA, CHORIPANES Y OLLA POPULAR EN PLENA AVENIDA',
    subheadline:
      'Delegados montaron acampe con mate y asado para sostener la medida de fuerza.',
  },
  {
    src: '/paro-marcha-3.jpg',
    alt: 'Marcha gremial con bombos, carteles y micros en la avenida',
    volanta: 'COBERTURA ESPECIAL',
    location: 'MÓVIL EN VIVO · CONGRESO',
    headline: 'COLUMNAS Y MICROS COPAN EL CENTRO POR TIEMPO INDETERMINADO',
    subheadline:
      'Redoblantes y bombos mantienen frenado el laburo en toda la zona.',
  },
];

const TICKER_ITEMS =
  'CORTARON AV. 9 DE JULIO, AV. DE MAYO Y CORRIENTES  •  PARO GENERAL DE LA CGT TRAS INTENTO PATRONAL DE AUMENTAR LA PRODUCTIVIDAD  •  BOMBOS, REDOBLANTES Y CHORIPANES EN LA PUERTA DE LA SEDE  •  SE SUSPENDEN LAS CONSULTAS HASTA QUE TERMINEN LOS BOMBOS  •  ';

const SLIDE_INTERVAL_MS = 5000;

export function ParoOverlay({ remainingSeconds }: ParoOverlayProps) {
  const [{ activeIndex, prevIndex }, setSlideState] = useState<{
    activeIndex: number;
    prevIndex: number | null;
  }>({
    activeIndex: 0,
    prevIndex: null,
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideState((prev) => ({
        prevIndex: prev.activeIndex,
        activeIndex: (prev.activeIndex + 1) % MARCHA_SLIDES.length,
      }));
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const currentSlide = MARCHA_SLIDES[activeIndex];

  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 p-2.5 backdrop-blur-[1.5px] select-none animate-fadeSlideIn sm:p-5 lg:px-10 lg:py-5"
      role="region"
      aria-label="Transmisión en vivo: paro general de la CGT"
    >
      {/* Marco fino de pantalla de televisor moderno (sin estilo retro) */}
      <div className="relative flex aspect-[4/3] max-h-full w-full max-w-[1080px] flex-col rounded-2xl bg-gradient-to-b from-[#2e2e34] via-[#18181b] to-[#101012] p-[4px] shadow-[0_24px_70px_rgba(0,0,0,0.88)] ring-1 ring-white/15 sm:aspect-auto sm:h-full sm:max-h-[620px] sm:p-[6px]">
        {/* Pantalla de transmisión */}
        <div className="relative flex-1 overflow-hidden rounded-[11px] bg-black ring-1 ring-inset ring-white/10 sm:rounded-[12px]">
          {/* Fotos de marcha gremial con crossfade y zoom suave continuo (sin sacudida de bombo) */}
          <div className="absolute inset-0">
            {MARCHA_SLIDES.map((slide, idx) => {
              const isActive = idx === activeIndex;
              const isZooming = isActive || idx === prevIndex;
              const zoomAnimation =
                idx % 2 === 0 ? 'animate-kenBurnsIn' : 'animate-kenBurnsAlt';

              return (
                <img
                  key={slide.src}
                  src={slide.src}
                  alt={slide.alt}
                  draggable={false}
                  className={`absolute inset-0 h-full w-full object-cover object-center will-change-transform transition-opacity duration-1000 ease-in-out ${
                    isActive ? 'opacity-100' : 'opacity-0'
                  } ${isZooming ? zoomAnimation : ''}`}
                />
              );
            })}
          </div>

          {/* Viñeta sutil superior e inferior para legibilidad de los graphs */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(0, 0, 0, 0.56) 0%, rgba(0, 0, 0, 0.04) 24%, rgba(0, 0, 0, 0.08) 58%, rgba(0, 0, 0, 0.88) 100%)',
            }}
          />

          {/* Mosca superior izquierda estilo YouTube Live / Canal de noticias */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5 sm:top-3.5 sm:left-3.5">
            <div className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0b1324]/85 px-2 py-1 text-[10px] font-black tracking-wide text-white shadow-lg backdrop-blur-md sm:px-2.5 sm:text-xs">
              <span className="text-sky-400">CGT</span>
              <span>NOTICIAS</span>
              <span className="rounded bg-white/15 px-1 py-0.5 text-[8px] font-bold text-white/90 sm:text-[9px]">
                HD
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md bg-[#dc2626] px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white shadow-lg sm:px-2.5 sm:text-xs">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-80" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
              </span>
              <span>EN VIVO</span>
            </div>

            <div className="hidden xs:inline-flex items-center gap-1 rounded-md border border-white/10 bg-black/60 px-2 py-1 text-[10px] font-medium text-white/90 backdrop-blur-sm sm:text-[11px]">
              <Eye className="h-3 w-3 text-white/75" />
              <span className="tabular-nums">40.4K viendo</span>
            </div>
          </div>

          {/* Graph de noticiero inferior + marquesina + barra roja YouTube Live */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col">
            {/* Volanta y ubicación del móvil */}
            <div className="mb-1 flex items-center gap-1.5 px-2.5 sm:px-4">
              <span className="shrink-0 rounded-sm bg-[#dc2626] px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white shadow sm:text-[10px]">
                {currentSlide.volanta}
              </span>
              <span className="truncate rounded-sm border border-white/15 bg-[#090d16]/85 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-sky-300 backdrop-blur-sm sm:text-[10px]">
                {currentSlide.location}
              </span>
            </div>

            {/* Zócalo principal del graph */}
            <div className="px-2.5 pb-1.5 sm:px-4 sm:pb-2">
              <div className="flex items-stretch overflow-hidden rounded-lg border border-white/15 bg-[#0c1220]/92 shadow-2xl backdrop-blur-md">
                <div className="w-1.5 shrink-0 bg-gradient-to-b from-rose-500 via-red-600 to-amber-400" />

                <div
                  key={activeIndex}
                  className="min-w-0 flex-1 px-2.5 py-1.5 animate-fadeSlideIn sm:px-3.5 sm:py-2"
                >
                  <div className="line-clamp-2 text-xs font-extrabold uppercase leading-tight tracking-tight text-white drop-shadow-sm sm:line-clamp-1 sm:text-base md:text-lg">
                    {currentSlide.headline}
                  </div>
                  <p className="mt-0.5 hidden truncate text-xs text-slate-300 sm:block">
                    {currentSlide.subheadline}
                  </p>
                </div>

                <div
                  className="flex shrink-0 flex-col items-center justify-center border-l border-white/15 bg-[#991b1b]/95 px-2.5 py-1 text-white sm:px-3.5"
                  title="El paro dura hasta que terminen los bombos"
                >
                  <span className="text-[8px] font-bold uppercase tracking-wider text-amber-200 sm:text-[9px]">
                    SE LEVANTA
                  </span>
                  <div className="mt-0.5 flex items-center gap-1">
                    <Drum className="h-3.5 w-3.5 text-amber-300 animate-bomboHit" />
                    <span className="text-xs font-black tabular-nums sm:text-sm">
                      {remainingSeconds}s
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Marquesina de noticias urgente */}
            <div className="flex items-center overflow-hidden border-t border-white/15 bg-[#080b12]/95 text-[10px] sm:text-[11px]">
              <span className="z-10 shrink-0 bg-[#dc2626] px-2 py-1 font-extrabold uppercase tracking-wider text-white sm:px-2.5">
                URGENTE
              </span>
              <div className="relative flex-1 overflow-hidden py-1">
                <div className="flex w-max animate-newsTicker whitespace-nowrap font-medium text-white/90">
                  <span className="pr-4">{TICKER_ITEMS}</span>
                  <span className="pr-4" aria-hidden="true">
                    {TICKER_ITEMS}
                  </span>
                </div>
              </div>
            </div>

            {/* Barra roja inferior estilo stream en vivo de YouTube */}
            <div className="h-[3px] w-full bg-white/20">
              <div className="h-full w-full bg-[#ff0033]" />
            </div>
          </div>
        </div>

        {/* Reborde inferior ultra fino estilo televisor moderno */}
        <div className="flex h-4 shrink-0 items-center justify-between px-3 text-[8px] font-semibold uppercase tracking-[0.32em] text-white/30 sm:h-[18px]">
          <span className="w-2" aria-hidden="true" />
          <span>CGT · TV</span>
          <span
            className="h-1.5 w-1.5 rounded-full bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.9)]"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
}
