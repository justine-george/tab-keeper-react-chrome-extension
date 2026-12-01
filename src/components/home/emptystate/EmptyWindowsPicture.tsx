import { useThemeColors } from '../../../hooks/useThemeColors';
import { outlineProps } from '../../common/softArt';
import { MARK_MINT } from '../../common/markColours';

const WIDTH = 168;
const HEIGHT = 112;

// KAN-1038 S2. Two windows, the front one tagged in the mark's mint; the theme's own tokens draw the rest.
export default function EmptyWindowsPicture({ scale }: { scale: number }) {
  const C = useThemeColors();
  const window = (x: number, y: number, rows: string[]) => (
    <g transform={`translate(${x} ${y})`}>
      <rect width="112" height="76" rx="8" fill={C.PRIMARY_COLOR} />
      <path
        d="M0 8a8 8 0 0 1 8-8h96a8 8 0 0 1 8 8v8H0z"
        fill={C.SECONDARY_COLOR}
      />
      {rows.map((dot, i) => (
        <g key={i} transform={`translate(10 ${26 + i * 16})`}>
          <rect width="9" height="9" rx="2.5" fill={dot} />
          <rect
            x="15"
            y="2"
            width={i === 1 ? 52 : 70}
            height="5"
            rx="2.5"
            fill={C.HOVER_COLOR}
          />
        </g>
      ))}
      <rect
        width="112"
        height="76"
        rx="8"
        fill="none"
        stroke={C.PANEL_BORDER_COLOR}
        {...outlineProps}
      />
    </g>
  );
  return (
    <svg
      data-empty-windows-picture=""
      width={WIDTH * scale}
      height={HEIGHT * scale}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true"
      focusable="false"
    >
      {window(48, 4, [])}
      {window(12, 28, [C.LABEL_L3_COLOR, MARK_MINT, C.LABEL_L3_COLOR])}
      <path d="M106 28h12v18l-6-4.5-6 4.5z" fill={MARK_MINT} />
    </svg>
  );
}
