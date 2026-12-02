export function CgtBackdrop() {
  return (
    <div
      className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden bg-[#212121]"
      aria-hidden="true"
    >
      {/* Brillo gris neutro detrás de la silueta para recortarla limpiamente sobre #212121 */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 85% 78% at 50% 62%, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.02) 54%, transparent 86%)',
        }}
      />

      {/* Silueta centrada de la imagen con opacidad moderada para priorizar legibilidad */}
      <img
        src="/silueta-cgt.png"
        alt=""
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover object-bottom opacity-45 sm:object-contain sm:object-bottom"
      />

      {/* Degradado oscuro sutil para mejorar el contraste del chat sin tapar la estética */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(20, 20, 20, 0.62) 0%, rgba(26, 26, 26, 0.38) 48%, rgba(18, 18, 18, 0.72) 100%)',
        }}
      />
    </div>
  );
}
