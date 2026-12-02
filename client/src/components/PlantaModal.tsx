import { useEffect } from 'react';
import { Check, FileHeart, Sparkles, X } from 'lucide-react';

interface PlantaModalProps {
  modalType: 'planta' | 'carpeta' | null;
  onClose: () => void;
  onConfirmMock: (message: string) => void;
}

export function PlantaModal({
  modalType,
  onClose,
  onConfirmMock,
}: PlantaModalProps) {
  useEffect(() => {
    if (!modalType) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalType, onClose]);

  if (!modalType) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={
        modalType === 'planta'
          ? 'Pasarse a Planta Permanente'
          : 'Certificado de Carpeta Médica'
      }
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#2a2a2a] p-5 shadow-2xl animate-fadeSlideIn"
        onClick={(e) => e.stopPropagation()}
      >
        {modalType === 'planta' ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Pasarse a Planta Permanente
                  </h2>
                  <p className="text-xs text-[#b4b4b4]">
                    Plan oficial de beneficios gremiales · Convenio 404/26
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#b4b4b4] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-[#1f1f1f] p-4">
                <div className="text-sm font-semibold text-white">Monotributista</div>
                <div className="mt-1 text-xl font-bold text-[#ececec]">
                  $0 <span className="text-xs font-normal text-[#8e8e8e]">/ mes</span>
                </div>
                <p className="mt-1 text-xs text-[#b4b4b4]">Tu plan actual de trinchera.</p>
                <ul className="mt-3 space-y-2 text-xs text-[#d4d4d4]">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#8e8e8e]" />
                    <span>Asambleas en vivo por streaming</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#8e8e8e]" />
                    <span>Derecho a tocar el bombo</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#8e8e8e]" />
                    <span>Sin aguinaldo ni café pago</span>
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-amber-400/40 bg-gradient-to-b from-amber-500/10 to-[#1f1f1f] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-amber-300">
                    Planta Permanente
                  </span>
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-200">
                    Popular
                  </span>
                </div>
                <div className="mt-1 text-xl font-bold text-white">
                  $0{' '}
                  <span className="text-xs font-normal text-amber-200/80">
                    + 2% aporte solidario
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#b4b4b4]">
                  Estabilidad absoluta e inimputabilidad técnica.
                </p>
                <ul className="mt-3 space-y-2 text-xs text-[#ececec]">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-amber-400" />
                    <span>Carpetas médicas ilimitadas los lunes</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-amber-400" />
                    <span>Prioridad en la fila del choripán</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-amber-400" />
                    <span>Bono navideño y caja sindical garantizada</span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#ececec] hover:bg-white/10"
              >
                Seguir en negro
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onConfirmMock(
                    'Solicitud de pase a Planta Permanente ingresada en Mesa de Entradas (demora estimada: 14 gestiones).',
                  );
                }}
                className="rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-white/90"
              >
                Tramitar pase a planta
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <FileHeart className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Certificado de Carpeta Médica
                  </h2>
                  <p className="text-xs text-[#b4b4b4]">
                    Obra Social Gremial de la Seccional (OSGC)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#b4b4b4] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-dashed border-white/25 bg-[#1b1b1b] p-4 font-mono text-xs leading-relaxed text-[#dcdcdc]">
              <div className="flex items-center justify-between border-b border-white/10 pb-2 text-[11px] text-[#8e8e8e]">
                <span>EXPTE. #00404-CGT</span>
                <span>VÁLIDO ANTE RRHH Y LA PATRONAL</span>
              </div>
              <p className="mt-3">
                Por la presente se certifica que el/la compañero/a presenta cuadro agudo de{' '}
                <strong className="text-amber-300">
                  alergia severa a la pala y síndrome de lunes laboral
                </strong>
                .
              </p>
              <p className="mt-2">
                Se prescriben <strong>72 horas de reposo absoluto</strong>, mate tibio,
                docena de facturas surtidas y prohibición total de fichar entrada o atender
                al jefe hasta el próximo feriado puente.
              </p>
              <div className="mt-3 border-t border-white/10 pt-2 text-right text-[11px] text-sky-400">
                Firma digital: Dr. Chori · Matrícula Gremial 1945
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onConfirmMock(
                    'Carpeta médica emitida. Presentala ante Recursos Humanos o la patronal bajo tu propia responsabilidad gremial.',
                  );
                }}
                className="rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-white/90"
              >
                Firmar y guardar licencia
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
