import { useId, type ReactNode } from 'react';
import { css } from '@emotion/react';

import TabKeeperMark from '../common/TabKeeperMark';
import { useThemeColors } from '../../hooks/useThemeColors';

// KAN-1050. The Default view cards' two pictures: the same Chrome and the same
// app in both, a pointer on Tab Keeper's icon; the app opens under it or as a tab.

type Colors = ReturnType<typeof useThemeColors>;

// KAN-1050. Chrome's parts are hairlines; Tab Keeper's panes are drawn heavier.
const STROKE = { CHROME: 1, APP: 1.2 } as const;
// KAN-905. Tab Keeper's parts rounded as the app is, in viewBox units; Chrome's window and toolbar stay square.
const ART_RADIUS = {
  POPUP: 6,
  PANE: 4,
  FIELD: 3.5,
  ROW: 3,
  TAB: 3,
  ADDRESS: 5,
} as const;
const TITLE = 4;
// The rows a line's width cycles through, so no two neighbours match.
const WIDTHS = [0.78, 0.6, 0.88, 0.52, 0.7, 0.64, 0.82];

const artStyle = css`
  display: block;
  width: 100%;
  height: auto;
`;

// A line of "text": round-ended.
const line = (x: number, y: number, width: number, fill: string, h = TITLE) => (
  <rect
    key={`${x}-${y}`}
    data-art-part="line"
    x={x}
    y={y}
    width={width}
    height={h}
    rx={h / 2}
    fill={fill}
  />
);

const mark = (x: number, y: number, size: number) => (
  <foreignObject x={x} y={y} width={size} height={size}>
    <TabKeeperMark size={`${size}px`} />
  </foreignObject>
);

// The app as it is in both windows: saved sessions beside the open session.
function App({
  C,
  x,
  y,
  w,
  h,
}: {
  C: Colors;
  x: number;
  y: number;
  w: number;
  h: number;
}) {
  const clip = useId();
  const gap = 4;
  const leftW = Math.round(Math.min(64, w * 0.42));
  const rx = x + leftW + gap;
  const rw = w - leftW - gap;
  const bottom = y + h - 3;
  const titles: ReactNode[] = [];
  for (let i = 0, ry = y + 45; ry + TITLE <= bottom; i++, ry += 15)
    titles.push(line(x + 7, ry, (leftW - 16) * WIDTHS[i % 7], C.TEXT_COLOR));
  const tabs: ReactNode[] = [];
  for (let i = 0, ty = y + 22; ty + TITLE <= bottom; i++, ty += 11) {
    tabs.push(
      <circle
        key={`dot-${ty}`}
        cx={rx + 8}
        cy={ty + TITLE / 2}
        r="2.6"
        fill={C.LABEL_L3_COLOR}
      />,
      line(rx + 14, ty, (rw - 24) * WIDTHS[(i + 2) % 7], C.LABEL_L2_COLOR)
    );
  }
  return (
    <g data-art-part="app">
      <g data-art-part="sessions">
        <rect
          data-art-part="frame"
          x={x + 0.5}
          y={y + 0.5}
          width={leftW - 1}
          height={h - 1}
          rx={ART_RADIUS.PANE}
          fill={C.PRIMARY_COLOR}
          stroke={C.TEXT_COLOR}
          strokeWidth={STROKE.APP}
        />
        {mark(x + 5, y + 4, 7)}
        {line(x + 15, y + 5.5, leftW * 0.3, C.TEXT_COLOR)}
        {[0, 4.5, 9].map((d) => (
          <circle
            key={d}
            cx={x + leftW - 15 + d}
            cy={y + 7.5}
            r="1.2"
            fill={C.LABEL_L2_COLOR}
          />
        ))}
        <rect
          data-art-part="search"
          x={x + 4.5}
          y={y + 15.5}
          width={leftW - 9}
          height="7"
          rx={ART_RADIUS.FIELD}
          fill="none"
          stroke={C.PANEL_BORDER_COLOR}
          strokeWidth={STROKE.CHROME}
        />
        {/* Set in from the pane's sides, as the app's highlight is. */}
        <rect
          data-art-part="selected"
          x={x + 3}
          y={y + 26}
          width={leftW - 6}
          height="14"
          rx={ART_RADIUS.ROW}
          fill={C.SELECTION_COLOR}
        />
        {line(x + 7, y + 31, (leftW - 16) * 0.7, C.TEXT_COLOR)}
        {titles}
      </g>
      <g data-art-part="open-session">
        <clipPath id={clip}>
          <rect
            x={rx + 0.5}
            y={y + 0.5}
            width={rw - 1}
            height={h - 1}
            rx={ART_RADIUS.PANE}
          />
        </clipPath>
        <rect
          x={rx + 0.5}
          y={y + 0.5}
          width={rw - 1}
          height={h - 1}
          rx={ART_RADIUS.PANE}
          fill={C.PRIMARY_COLOR}
        />
        <rect
          data-art-part="header"
          x={rx}
          y={y}
          width={rw}
          height="15"
          fill={C.SELECTION_COLOR}
          clipPath={`url(#${clip})`}
        />
        {line(rx + 5, y + 5.5, rw * 0.3, C.TEXT_COLOR)}
        {tabs}
        {/* The frame over its contents, so the header meets its stroke. */}
        <rect
          data-art-part="frame"
          x={rx + 0.5}
          y={y + 0.5}
          width={rw - 1}
          height={h - 1}
          rx={ART_RADIUS.PANE}
          fill="none"
          stroke={C.TEXT_COLOR}
          strokeWidth={STROKE.APP}
        />
      </g>
    </g>
  );
}

// A tab in Chrome's strip: the active one joins the toolbar.
function Tab({
  C,
  x,
  w,
  isActive,
  isTabKeeper,
}: {
  C: Colors;
  x: number;
  w: number;
  isActive: boolean;
  isTabKeeper: boolean;
}) {
  const [top, bottom] = [5, 20];
  const cy = (top + bottom) / 2;
  const r = ART_RADIUS.TAB;
  return (
    <g data-art-part="tab" data-active={isActive ? '' : undefined}>
      {isActive && (
        <path
          d={`M${x} ${bottom}V${top + r}q0-${r} ${r}-${r}h${w - 2 * r}q${r} 0 ${r} ${r}V${bottom}`}
          fill={C.PRIMARY_COLOR}
          stroke={C.PANEL_BORDER_COLOR}
          strokeWidth={STROKE.CHROME}
        />
      )}
      {isTabKeeper ? (
        mark(x + 4, cy - 4, 8)
      ) : (
        <circle cx={x + 8} cy={cy} r="2.4" fill={C.LABEL_L3_COLOR} />
      )}
      {line(
        x + 15,
        cy - 1.25,
        w - 30,
        isTabKeeper ? C.TEXT_COLOR : C.LABEL_L3_COLOR,
        2.5
      )}
      {isActive && (
        <path
          d={`M${x + w - 10} ${cy - 2.5}l5 5m0-5l-5 5`}
          stroke={C.LABEL_L2_COLOR}
          strokeWidth="1"
        />
      )}
    </g>
  );
}

// Chrome's toolbar, the same in both pictures: the address field, Tab Keeper's
// icon with the pointer clicking it, the menu.
function Toolbar({ C }: { C: Colors }) {
  return (
    <g data-art-part="toolbar">
      <rect
        data-art-part="band"
        x="0.5"
        y="20"
        width="219"
        height="18"
        fill={C.PRIMARY_COLOR}
      />
      <rect
        data-art-part="address"
        x="8"
        y="24"
        width="150"
        height="10"
        rx={ART_RADIUS.ADDRESS}
        fill={C.SELECTION_COLOR}
      />
      <g data-art-part="icon">{mark(180, 23, 12)}</g>
      <g data-art-part="menu">
        {[25, 29, 33].map((cy) => (
          <circle key={cy} cx="206" cy={cy} r="1.2" fill={C.TEXT_COLOR} />
        ))}
      </g>
      <path
        data-art-part="pointer"
        d="M189 30l0 12.5l3.2-3l2.4 5.2l2.2-1l-2.4-5.1l4.4-0.4z"
        fill={C.PRIMARY_COLOR}
        stroke={C.TEXT_COLOR}
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </g>
  );
}

// The window around everything, the tab strip, and the line under the toolbar, beneath the pointer.
function Chrome({ C, children }: { C: Colors; children: ReactNode }) {
  return (
    <>
      <rect x="0" y="0" width="220" height="120" fill={C.PRIMARY_COLOR} />
      <rect
        x="0.5"
        y="0.5"
        width="219"
        height="19.5"
        fill={C.SELECTION_COLOR}
      />
      <path
        data-art-part="divider"
        d="M0.5 38.5h219"
        stroke={C.PANEL_BORDER_COLOR}
        strokeWidth={STROKE.CHROME}
      />
      {children}
      <rect
        data-art-part="window"
        x="0.5"
        y="0.5"
        width="219"
        height="119"
        fill="none"
        stroke={C.PANEL_BORDER_COLOR}
        strokeWidth={STROKE.CHROME}
      />
    </>
  );
}

const Picture = ({ children }: { children: ReactNode }) => (
  <svg
    viewBox="0 0 220 120"
    aria-hidden="true"
    focusable="false"
    css={artStyle}
  >
    {children}
  </svg>
);

// The page you are on stays the active tab; the app hangs under the icon over it.
export function CompactViewArt() {
  const C = useThemeColors();
  const shadow = useId();
  return (
    <Picture>
      <Chrome C={C}>
        <Tab C={C} x={6} w={66} isActive isTabKeeper={false} />
        <Tab C={C} x={74} w={56} isActive={false} isTabKeeper={false} />
        <g data-art-part="page">
          {line(12, 48, 60, C.LABEL_L3_COLOR)}
          {[58, 65, 72, 79, 90, 97, 104].map((y, i) =>
            line(12, y, 70 * WIDTHS[i % 7], C.LABEL_L3_COLOR, 2.5)
          )}
        </g>
        <g data-art-part="popup">
          {/* A shadow lifts Chrome's popup off the page; on the dark themes the hairline does it. */}
          <filter id={shadow} x="-20%" y="-20%" width="140%" height="150%">
            <feDropShadow
              dx="0"
              dy="2"
              stdDeviation="2.5"
              floodColor="#000"
              floodOpacity="0.28"
            />
          </filter>
          <rect
            data-art-part="frame"
            x="95.5"
            y="40.5"
            width="119"
            height="76"
            rx={ART_RADIUS.POPUP}
            fill={C.PRIMARY_COLOR}
            stroke={C.PANEL_BORDER_COLOR}
            strokeWidth={STROKE.CHROME}
            filter={`url(#${shadow})`}
          />
          <App C={C} x={99} y={44} w={112} h={69} />
        </g>
        <Toolbar C={C} />
      </Chrome>
    </Picture>
  );
}

// Tab Keeper's tab is the active one, and the app fills the page.
export function FullViewArt() {
  const C = useThemeColors();
  return (
    <Picture>
      <Chrome C={C}>
        <Tab C={C} x={6} w={56} isActive={false} isTabKeeper={false} />
        <Tab C={C} x={64} w={66} isActive isTabKeeper />
        <App C={C} x={6} y={43} w={208} h={71} />
        <Toolbar C={C} />
      </Chrome>
    </Picture>
  );
}
