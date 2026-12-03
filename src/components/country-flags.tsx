/**
 * Flags of the five countries Geez Squad coaches in (India first, then the US, the UK, the UAE
 * for Dubai and Australia), drawn as inline SVG so they stay sharp from a 7px logo circle to a
 * full-width hero backdrop. Simplified where detail would be lost (star counts, the Union
 * Jack's counterchange) but in the official colours and proportions. No ids, so any number of
 * copies can share a page.
 */

type FlagProps = {
  /** `slice` fills a circle or card; `none` stretches to the box (for waving panels). */
  fit?: 'slice' | 'none';
  className?: string;
};

const svgProps = (viewBox: string, fit: FlagProps['fit'], className?: string) => ({
  viewBox,
  className,
  preserveAspectRatio: fit === 'none' ? 'none' : 'xMidYMid slice',
  'aria-hidden': true as const,
  focusable: 'false' as const,
});

/** Points of a regular star centred at (cx, cy). */
function star(cx: number, cy: number, outer: number, points = 5, innerRatio = 0.42) {
  const inner = outer * innerRatio;
  const coords: string[] = [];
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 ? inner : outer;
    const angle = -Math.PI / 2 + (i * Math.PI) / points;
    coords.push(
      `${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`,
    );
  }
  return coords.join(' ');
}

const CHAKRA_SPOKES = Array.from({ length: 24 }, (_, i) => (i * 360) / 24);

export function IndiaFlag({ fit = 'slice', className }: FlagProps) {
  return (
    <svg {...svgProps('0 0 30 20', fit, className)}>
      <rect width="30" height="6.67" fill="#FF9933" />
      <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
      <rect y="13.33" width="30" height="6.67" fill="#138808" />
      <g transform="translate(15 10)" stroke="#000080" fill="none">
        <circle r="2.75" strokeWidth="0.45" />
        {CHAKRA_SPOKES.map((angle) => (
          <line key={angle} y2="-2.6" strokeWidth="0.18" transform={`rotate(${angle})`} />
        ))}
        <circle r="0.5" fill="#000080" stroke="none" />
      </g>
    </svg>
  );
}

const US_STRIPES = Array.from({ length: 13 }, (_, i) => i);
const US_STARS = Array.from({ length: 5 }, (_, row) =>
  Array.from({ length: row % 2 ? 5 : 6 }, (_, col) => ({
    x: 1.3 + col * 2.5 + (row % 2 ? 1.25 : 0),
    y: 1.1 + row * 2.1,
  })),
).flat();

export function UsFlag({ fit = 'slice', className }: FlagProps) {
  return (
    <svg {...svgProps('0 0 38 20', fit, className)}>
      {US_STRIPES.map((i) => (
        <rect
          key={i}
          y={(i * 20) / 13}
          width="38"
          height={20 / 13 + 0.02}
          fill={i % 2 ? '#FFFFFF' : '#B22234'}
        />
      ))}
      <rect width="15.2" height="10.77" fill="#3C3B6E" />
      {US_STARS.map((point) => (
        <polygon
          key={`${point.x}-${point.y}`}
          points={star(point.x, point.y, 0.62)}
          fill="#FFFFFF"
        />
      ))}
    </svg>
  );
}

/** The Union Jack on a 60×30 grid (also the Australian canton at half size). */
function UnionJack() {
  return (
    <>
      <rect width="60" height="30" fill="#012169" />
      <path d="M0 0 60 30M60 0 0 30" stroke="#FFFFFF" strokeWidth="6" />
      <path d="M0 0 60 30M60 0 0 30" stroke="#C8102E" strokeWidth="2" />
      <path d="M30 0v30M0 15h60" stroke="#FFFFFF" strokeWidth="10" />
      <path d="M30 0v30M0 15h60" stroke="#C8102E" strokeWidth="6" />
    </>
  );
}

export function UkFlag({ fit = 'slice', className }: FlagProps) {
  return (
    <svg {...svgProps('0 0 60 30', fit, className)}>
      <UnionJack />
    </svg>
  );
}

export function UaeFlag({ fit = 'slice', className }: FlagProps) {
  return (
    <svg {...svgProps('0 0 12 6', fit, className)}>
      <rect width="12" height="2" fill="#00732F" />
      <rect y="2" width="12" height="2" fill="#FFFFFF" />
      <rect y="4" width="12" height="2" fill="#000000" />
      <rect width="3" height="6" fill="#FF0000" />
    </svg>
  );
}

const SOUTHERN_CROSS = [
  { x: 45, y: 25, r: 1.9 },
  { x: 37.5, y: 13.6, r: 1.9 },
  { x: 45, y: 4.6, r: 1.9 },
  { x: 52, y: 11.4, r: 1.9 },
  { x: 48.4, y: 16.4, r: 1.1 },
];

export function AustraliaFlag({ fit = 'slice', className }: FlagProps) {
  return (
    <svg {...svgProps('0 0 60 30', fit, className)}>
      <rect width="60" height="30" fill="#012169" />
      <g transform="scale(0.5)">
        <UnionJack />
      </g>
      <polygon points={star(15, 22.5, 4.5, 7, 0.45)} fill="#FFFFFF" />
      {SOUTHERN_CROSS.map((s) => (
        <polygon
          key={`${s.x}-${s.y}`}
          points={star(s.x, s.y, s.r, s.r > 1.5 ? 7 : 5, 0.45)}
          fill="#FFFFFF"
        />
      ))}
    </svg>
  );
}

export type CountryId = 'in' | 'us' | 'uk' | 'ae' | 'au';

export const COUNTRIES: {
  id: CountryId;
  name: string;
  city: string;
  Flag: (props: FlagProps) => React.JSX.Element;
}[] = [
  { id: 'in', name: 'India', city: 'Chennai', Flag: IndiaFlag },
  { id: 'us', name: 'United States', city: 'New York', Flag: UsFlag },
  { id: 'uk', name: 'United Kingdom', city: 'London', Flag: UkFlag },
  { id: 'ae', name: 'United Arab Emirates', city: 'Dubai', Flag: UaeFlag },
  { id: 'au', name: 'Australia', city: 'Sydney', Flag: AustraliaFlag },
];
