import { SOFT, SoftBox } from './softArt';
import { useThemeColors } from '../../hooks/useThemeColors';

const LINE_WIDTHS = [44, 32];

// A soft window with nothing in it but two lines, and the magnifier over its corner.
export default function NoMatchArt() {
  const C = useThemeColors();

  return (
    <svg
      viewBox="0 0 96 72"
      aria-hidden="true"
      focusable="false"
      style={{
        display: 'block',
        flexShrink: 0,
        marginBottom: 4,
        width: '6rem',
        height: '4.5rem',
      }}
    >
      <SoftBox x={4} y={4} w={70} h={54} band={13}>
        {LINE_WIDTHS.map((width, i) => (
          <rect
            key={width}
            x={9}
            y={22 + i * 12}
            width={width}
            height={SOFT.LINE}
            rx={2.5}
            fill={C.HOVER_COLOR}
          />
        ))}
      </SoftBox>
      <circle
        cx={68}
        cy={46}
        r={12}
        fill={C.PRIMARY_COLOR}
        stroke={C.LABEL_L2_COLOR}
        strokeWidth={3}
      />
      <path
        d="M77 55l9 9"
        stroke={C.LABEL_L2_COLOR}
        strokeWidth={4}
        strokeLinecap="round"
      />
    </svg>
  );
}
