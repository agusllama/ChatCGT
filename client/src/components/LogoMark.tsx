import { useId } from 'react';

interface LogoMarkProps {
  className?: string;
  detailed?: boolean;
}

const GEAR_ANGLES = [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5];

export function LogoMark({ className = 'w-8 h-8', detailed = false }: LogoMarkProps) {
  const uid = useId().replace(/:/g, '');
  const clipId = `cgt-inner-${uid}`;
  const topArcId = `cgt-arc-top-${uid}`;
  const bottomArcId = `cgt-arc-bottom-${uid}`;

  const innerRadius = detailed ? 29 : 34;

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Escudo de la CGT"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="50" cy="50" r={innerRadius} />
        </clipPath>
        <path
          id={topArcId}
          d="M 14.5 52 A 35.5 35.5 0 1 1 85.5 52"
        />
        <path
          id={bottomArcId}
          d="M 13.5 52 A 36.5 36.5 0 0 0 86.5 52"
        />
      </defs>

      {/* Rueda dentada industrial del movimiento obrero */}
      <g>
        {GEAR_ANGLES.map((angle) => (
          <rect
            key={angle}
            x="44.5"
            y="3"
            width="11"
            height="94"
            rx="2"
            fill="#d4d4d4"
            transform={`rotate(${angle} 50 50)`}
          />
        ))}
      </g>

      {/* Corona exterior del sello */}
      <circle
        cx="50"
        cy="50"
        r="41"
        fill="#1a1a1a"
        stroke="#ececec"
        strokeWidth="2.4"
      />

      {/* Texto circular oficial cuando está en modo detallado */}
      {detailed && (
        <g>
          <circle
            cx="50"
            cy="50"
            r="39"
            stroke="#74ACDF"
            strokeWidth="1"
            strokeOpacity="0.65"
          />
          <text
            fill="#ececec"
            fontSize="4.6"
            fontWeight="700"
            letterSpacing="0.7"
            fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif"
          >
            <textPath href={`#${topArcId}`} startOffset="50%" textAnchor="middle">
              CONFEDERACIÓN GENERAL DEL TRABAJO
            </textPath>
          </text>
          <text
            fill="#74ACDF"
            fontSize="4.6"
            fontWeight="800"
            letterSpacing="1.3"
            fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif"
          >
            <textPath href={`#${bottomArcId}`} startOffset="50%" textAnchor="middle">
              • REPÚBLICA ARGENTINA •
            </textPath>
          </text>
        </g>
      )}

      {/* Disco central con los colores argentinos y el mapa */}
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="100" height="100" fill="#171717" />

        {/* Bandas celeste y blanco en diagonal suave dentro del escudo */}
        <g transform="rotate(-18 50 50)">
          <rect x="-10" y="10" width="120" height="27" fill="#74ACDF" fillOpacity="0.34" />
          <rect x="-10" y="37" width="120" height="26" fill="#ffffff" fillOpacity="0.16" />
          <rect x="-10" y="63" width="120" height="27" fill="#74ACDF" fillOpacity="0.34" />
        </g>

        {/* Silueta estilizada del mapa argentino */}
        <path
          d="M52 19L58 22L63 29L60 35L62 41L56 49L51 58L47 68L45 78L48 83L42 84L39 76L41 64L42 52L40 41L43 30L46 22Z"
          fill="#74ACDF"
          fillOpacity="0.45"
          stroke="#ececec"
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />

        {/* Pequeño Sol de Mayo */}
        <circle cx="50" cy="50" r="3.4" fill="#f5b800" fillOpacity="0.9" />
      </g>

      {/* Borde celeste del disco interior */}
      <circle
        cx="50"
        cy="50"
        r={innerRadius}
        stroke="#74ACDF"
        strokeWidth={detailed ? '2' : '2.3'}
      />

      {/* Siglas icónicas C G T en escalera diagonal */}
      <g
        fill="#ffffff"
        stroke="#111111"
        strokeWidth={detailed ? '3.4' : '4.2'}
        strokeLinejoin="round"
        style={{ paintOrder: 'stroke fill' }}
        fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"
        fontWeight="900"
        textAnchor="middle"
      >
        <text
          x={detailed ? '34' : '32'}
          y={detailed ? '46' : '45'}
          fontSize={detailed ? '20' : '24'}
        >
          C
        </text>
        <text
          x="50"
          y={detailed ? '57' : '58'}
          fontSize={detailed ? '20' : '24'}
          fill="#f5b800"
        >
          G
        </text>
        <text
          x={detailed ? '66' : '68'}
          y={detailed ? '68' : '71'}
          fontSize={detailed ? '20' : '24'}
        >
          T
        </text>
      </g>
    </svg>
  );
}
