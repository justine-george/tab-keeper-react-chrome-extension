import type { ReactNode } from 'react';
import { css } from '@emotion/react';

import {
  MintSquare,
  Pointer,
  SoftAppPanes,
  SoftBox,
  SoftChrome,
  pointerTipFor,
} from '../common/softArt';
import TabKeeperMark from '../common/TabKeeperMark';
import { useThemeColors } from '../../hooks/useThemeColors';

// KAN-1053. The Default view cards' two pictures, soft: the same Chrome, a pointer on Tab Keeper's icon.

const WINDOW = { X: 6, Y: 6, W: 208, H: 108 } as const;
const TAB_STRIP = 14;
const TOOLBAR_ROW = 16;
const MINT = 14;
// Tab Keeper's icon, in the window's own coordinates.
const ICON_X = WINDOW.W - 24;
const ICON_Y = TAB_STRIP + TOOLBAR_ROW / 2;
const PAGE_LINE_WIDTHS = [0.78, 0.6, 0.88, 0.52, 0.7];

const artStyle = css`
  display: block;
  width: 100%;
  height: auto;
`;

const iconOnMint = (
  <>
    <g data-art-part="mint">
      <MintSquare cx={ICON_X} cy={ICON_Y} size={MINT} />
    </g>
    <g data-art-part="icon">
      <foreignObject x={ICON_X - 5} y={ICON_Y - 5} width={10} height={10}>
        <div style={{ display: 'flex', width: 10, height: 10 }}>
          <TabKeeperMark size="10px" />
        </div>
      </foreignObject>
    </g>
  </>
);

function Picture({
  tabKeeperTabActive,
  children,
}: {
  tabKeeperTabActive: boolean;
  children: ReactNode;
}) {
  // The pointer is drawn in the picture's coordinates, after the window.
  const { tipX, tipY } = pointerTipFor(
    WINDOW.X + ICON_X,
    WINDOW.Y + ICON_Y,
    MINT
  );
  return (
    <svg
      viewBox="0 0 220 120"
      aria-hidden="true"
      focusable="false"
      css={artStyle}
    >
      <g data-art-part="chrome">
        <SoftChrome
          x={WINDOW.X}
          y={WINDOW.Y}
          w={WINDOW.W}
          h={WINDOW.H}
          tabKeeperTabActive={tabKeeperTabActive}
          icons={[{ at: ICON_X, node: iconOnMint }]}
        >
          {children}
        </SoftChrome>
      </g>
      <g data-art-part="pointer">
        <Pointer tipX={tipX} tipY={tipY} />
      </g>
    </svg>
  );
}

// The page you are on stays the active tab; the app hangs under the icon in a card.
export function CompactViewArt() {
  const C = useThemeColors();
  const top = TAB_STRIP + TOOLBAR_ROW;
  return (
    <Picture tabKeeperTabActive={false}>
      <g data-art-part="page">
        {PAGE_LINE_WIDTHS.map((width, i) => (
          <rect
            key={i}
            x="10"
            y={top + 10 + i * 10}
            width={70 * width}
            height="4"
            rx="2"
            fill={C.HOVER_COLOR}
          />
        ))}
      </g>
      <g data-art-part="popup">
        <SoftBox x={ICON_X - 92} y={top + 3.5} w={104} h={70}>
          <g data-art-part="app">
            <SoftAppPanes x={3} y={3.5} w={98} h={63} />
          </g>
        </SoftBox>
      </g>
    </Picture>
  );
}

// Tab Keeper's tab is the active one, and its panes fill the window.
export function FullViewArt() {
  return (
    <Picture tabKeeperTabActive>
      <g data-art-part="app">
        <SoftAppPanes
          x={6}
          y={TAB_STRIP + TOOLBAR_ROW + 5}
          w={WINDOW.W - 12}
          h={WINDOW.H - TAB_STRIP - TOOLBAR_ROW - 11}
        />
      </g>
    </Picture>
  );
}
