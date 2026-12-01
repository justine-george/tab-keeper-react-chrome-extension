import type { ReactNode } from 'react';

import TabKeeperMark from './TabKeeperMark';
import { MARK_MINT } from './markColours';
import { useThemeColors } from '../../hooks/useThemeColors';

// KAN-1053. The soft-style pieces the pictures share; every outline is drawn last.

export const SOFT = {
  RADIUS: 8,
  PANE_RADIUS: 5,
  MINT_RADIUS: 5,
  LINE: 5,
  OUTLINE: 1.5,
  MINT_OPACITY: 0.55,
} as const;

export const outlineProps = {
  strokeWidth: SOFT.OUTLINE,
  vectorEffect: 'non-scaling-stroke',
} as const;

export const TAB_STRIP = 14;
export const TOOLBAR_ROW = 16;
// Each line's share of the width it could fill.
export const LINE_SHARES = [0.78, 0.6, 0.88, 0.52, 0.7, 0.64, 0.82];

const bandPath = (x: number, w: number, r: number, band: number): string =>
  `M${x} ${r}a${r} ${r} 0 0 1 ${r}-${r}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${band - r}H${x}z`;

// Tab Keeper's floppy mark, drawn in a box at (x, y).
export const markAt = (x: number, y: number, size: number): ReactNode => (
  <foreignObject x={x} y={y} width={size} height={size}>
    <div style={{ display: 'flex', width: size, height: size }}>
      <TabKeeperMark size={`${size}px`} />
    </div>
  </foreignObject>
);

// A box's outline, drawn after its contents.
function Outline({
  x,
  y,
  w,
  h,
  radius,
}: {
  x?: number;
  y?: number;
  w: number;
  h: number;
  radius: number;
}) {
  const C = useThemeColors();
  return (
    <rect
      data-soft-part="outline"
      x={x}
      y={y}
      width={w}
      height={h}
      rx={radius}
      fill="none"
      stroke={C.PANEL_BORDER_COLOR}
      {...outlineProps}
    />
  );
}

export function SoftBox({
  x,
  y,
  w,
  h,
  band = 0,
  radius = SOFT.RADIUS,
  children,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  band?: number;
  radius?: number;
  children?: ReactNode;
}) {
  const C = useThemeColors();
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height={h} rx={radius} fill={C.PRIMARY_COLOR} />
      {band > 0 && (
        <path
          data-soft-part="band"
          d={bandPath(0, w, radius, band)}
          fill={C.SECONDARY_COLOR}
        />
      )}
      {children}
      <Outline w={w} h={h} radius={radius} />
    </g>
  );
}

// A soft Chrome window: tab strip, toolbar row (address pill, icons, menu), then the page.
export function SoftChrome({
  x,
  y,
  w,
  h,
  tabKeeperTabActive,
  icons,
  children,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  tabKeeperTabActive: boolean;
  icons: { at: number; node: ReactNode }[];
  children?: ReactNode;
}) {
  const C = useThemeColors();
  const r = SOFT.RADIUS;
  const ty = TAB_STRIP + TOOLBAR_ROW / 2;
  // With no icons the address pill runs to just before the menu dots.
  const pillRightEdge =
    icons.length === 0 ? w - 15 : Math.min(...icons.map((i) => i.at)) - 14;
  const tab = (
    tx: number,
    tw: number,
    active: boolean,
    isTabKeeper: boolean
  ) => (
    <g key={tx}>
      {active && (
        <path
          data-soft-part="active-tab"
          d={`M${tx} ${TAB_STRIP}V${4 + 4}q0-4 4-4h${tw - 8}q4 0 4 4V${TAB_STRIP}z`}
          fill={C.PRIMARY_COLOR}
        />
      )}
      {isTabKeeper ? (
        markAt(tx + 4, 5.5, 7)
      ) : (
        <rect
          x={tx + 5}
          y={7}
          width="5"
          height="5"
          rx="1.5"
          fill={C.LABEL_L3_COLOR}
        />
      )}
      <rect
        x={tx + 14}
        y={8}
        width={tw - 24}
        height="3"
        rx="1.5"
        fill={active ? C.HOVER_COLOR : C.LABEL_L3_COLOR}
        opacity={active ? 1 : 0.5}
      />
    </g>
  );
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height={h} rx={r} fill={C.PRIMARY_COLOR} />
      <path
        data-soft-part="band"
        d={bandPath(0, w, r, TAB_STRIP)}
        fill={C.SECONDARY_COLOR}
      />
      {tabKeeperTabActive
        ? [tab(6, 44, false, false), tab(52, 52, true, true)]
        : [tab(6, 52, true, false), tab(60, 44, false, false)]}
      <rect
        data-soft-part="address"
        x="7"
        y={ty - 4}
        width={pillRightEdge - 7}
        height="8"
        rx="4"
        fill={C.SECONDARY_COLOR}
      />
      {icons.map((i) => (
        <g key={i.at}>{i.node}</g>
      ))}
      {[-3.5, 0, 3.5].map((d) => (
        <circle key={d} cx={w - 9} cy={ty + d} r="1.1" fill={C.TEXT_COLOR} />
      ))}
      <path
        d={`M0 ${TAB_STRIP + TOOLBAR_ROW + 0.5}h${w}`}
        stroke={C.HOVER_COLOR}
        strokeWidth="1"
      />
      {children}
      <Outline w={w} h={h} radius={r} />
    </g>
  );
}

// Tab Keeper's two panes: saved sessions (first row mint) beside the open one.
export function SoftAppPanes({
  x,
  y,
  w,
  h,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
}) {
  const C = useThemeColors();
  const r = SOFT.PANE_RADIUS;
  const savedW = Math.round(w * 0.42);
  const openX = x + savedW + 4;
  const openW = w - savedW - 4;
  const savedRows = Math.max(1, Math.floor((h - 28) / 11));
  const openRows = Math.max(1, Math.floor((h - 18) / 10));
  const fill = (px: number, pw: number) => (
    <rect
      x={px + 0.5}
      y={y + 0.5}
      width={pw - 1}
      height={h - 1}
      rx={r}
      fill={C.PRIMARY_COLOR}
    />
  );
  const outline = (px: number, pw: number) => (
    <Outline x={px + 0.5} y={y + 0.5} w={pw - 1} h={h - 1} radius={r} />
  );
  return (
    <g>
      {fill(x, savedW)}
      {markAt(x + 4, y + 4, 6)}
      <rect
        x={x + 13}
        y={y + 5.5}
        width={savedW * 0.35}
        height="3"
        rx="1.5"
        fill={C.LABEL_L2_COLOR}
      />
      <rect
        x={x + 4}
        y={y + 13}
        width={savedW - 8}
        height="6"
        rx="3"
        fill="none"
        stroke={C.HOVER_COLOR}
        strokeWidth="1"
      />
      {Array.from({ length: savedRows }, (_, i) => {
        const ry = y + 23 + i * 11;
        return (
          <g key={i}>
            {i === 0 && (
              <rect
                x={x + 2.5}
                y={ry - 2}
                width={savedW - 5}
                height="9"
                rx="2.5"
                fill={C.SECONDARY_COLOR}
              />
            )}
            <rect
              x={x + 5}
              y={ry}
              width="5"
              height="5"
              rx="1.5"
              fill={i === 0 ? MARK_MINT : C.LABEL_L3_COLOR}
            />
            <rect
              x={x + 13}
              y={ry + 1}
              width={(savedW - 20) * LINE_SHARES[i % 7]}
              height="3"
              rx="1.5"
              fill={C.HOVER_COLOR}
            />
          </g>
        );
      })}
      {fill(openX, openW)}
      <path
        data-soft-part="band"
        d={`M${openX + 0.5} ${y + 5.5}a5 5 0 0 1 5-5h${openW - 11}a5 5 0 0 1 5 5v5H${openX + 0.5}z`}
        fill={C.SECONDARY_COLOR}
      />
      <rect
        x={openX + 5}
        y={y + 4}
        width={openW * 0.35}
        height="3"
        rx="1.5"
        fill={C.LABEL_L2_COLOR}
      />
      {Array.from({ length: openRows }, (_, i) => {
        const ry = y + 16 + i * 10;
        return (
          <g key={`t${i}`}>
            <circle
              cx={openX + 7}
              cy={ry + 1.5}
              r="2"
              fill={C.LABEL_L3_COLOR}
            />
            <rect
              x={openX + 12}
              y={ry}
              width={(openW - 20) * LINE_SHARES[(i + 2) % 7]}
              height="3"
              rx="1.5"
              fill={C.HOVER_COLOR}
            />
          </g>
        );
      })}
      {outline(x, savedW)}
      {outline(openX, openW)}
    </g>
  );
}

// The square you click, centred on (cx, cy).
export function MintSquare({
  cx,
  cy,
  size,
}: {
  cx: number;
  cy: number;
  size: number;
}) {
  return (
    <rect
      data-soft-part="mint"
      x={cx - size / 2}
      y={cy - size / 2}
      width={size}
      height={size}
      rx={SOFT.MINT_RADIUS}
      fill={MARK_MINT}
      opacity={SOFT.MINT_OPACITY}
    />
  );
}

// A data-* attribute that names a part of a picture, for its tests.
type PartTag = { [attribute: `data-${string}`]: string };
const MARK_ON_MINT = 10;

// Tab Keeper's mark on the mint square you click, both centred on (cx, cy).
export function MarkOnMint({
  cx,
  cy,
  mintSize,
  mintTag,
  markTag,
}: {
  cx: number;
  cy: number;
  mintSize: number;
  mintTag: PartTag;
  markTag: PartTag;
}) {
  return (
    <>
      <g {...mintTag}>
        <MintSquare cx={cx} cy={cy} size={mintSize} />
      </g>
      <g {...markTag}>
        {markAt(cx - MARK_ON_MINT / 2, cy - MARK_ON_MINT / 2, MARK_ON_MINT)}
      </g>
    </>
  );
}

// The pointer's tip lands on the mint square's lower-right corner.
export const pointerTipFor = (
  cx: number,
  cy: number,
  mintSize: number
): { tipX: number; tipY: number } => ({
  tipX: cx + mintSize / 2,
  tipY: cy + mintSize / 2,
});

export function Pointer({ tipX, tipY }: { tipX: number; tipY: number }) {
  const C = useThemeColors();
  return (
    <path
      data-soft-part="pointer"
      d={`M${tipX} ${tipY}l0 12.5l3.2-3l2.4 5.2l2.2-1l-2.4-5.1l4.4-0.4z`}
      fill={C.PRIMARY_COLOR}
      stroke={C.TEXT_COLOR}
      strokeWidth="1"
      strokeLinejoin="round"
    />
  );
}

// The puzzle piece, as PuzzleGlyph draws it, centred on (cx, cy).
export function PuzzleShape({
  cx,
  cy,
  size,
  color,
}: {
  cx: number;
  cy: number;
  size: number;
  color: string;
}) {
  return (
    <svg
      x={cx - size / 2}
      y={cy - size / 2}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      overflow="visible"
    >
      <path
        d="M3 5.2H18a1 1 0 0 1 1 1V21.4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V17C3.6 16.5 5 15.6 5 13.8C5 12 3.6 11.1 2 10.6V6.2a1 1 0 0 1 1-1Z"
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        fill={color}
        d="M7.6 5.2C7.8 2.8 9 1.2 10.5 1.2C12 1.2 13.2 2.8 13.4 5.2ZM19 11C21.3 11.2 23 12.4 23 13.8C23 15.2 21.3 16.4 19 16.6Z"
      />
    </svg>
  );
}

// The pin, Material's keep, centred on (cx, cy).
export function PinShape({
  cx,
  cy,
  size,
  color,
}: {
  cx: number;
  cy: number;
  size: number;
  color: string;
}) {
  return (
    <svg
      x={cx - size / 2}
      y={cy - size / 2}
      width={size}
      height={size}
      viewBox="0 -920 960 960"
      overflow="visible"
    >
      <path
        fill={color}
        d="M640-760v280l68 68q6 6 9 13.5t3 15.5v23q0 17-11.5 28.5T680-320H520v234q0 17-11.5 28.5T480-46q-17 0-28.5-11.5T440-86v-234H280q-17 0-28.5-11.5T240-360v-23q0-8 3-15.5t9-13.5l68-68v-280q-17 0-28.5-11.5T280-800q0-17 11.5-28.5T320-840h320q17 0 28.5 11.5T680-800q0 17-11.5 28.5T640-760ZM354-400h252l-46-46v-314H400v314l-46 46Z"
      />
    </svg>
  );
}
