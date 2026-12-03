import type { ReactNode } from 'react';
import { css } from '@emotion/react';

import {
  MarkOnMint,
  Pointer,
  SoftAppPanes,
  SoftBox,
  SoftChrome,
  LINE_SHARES,
  pointerTipFor,
} from '../common/softArt';
import { useThemeColors } from '../../hooks/useThemeColors';
import {
  BELOW_TOOLBAR,
  FULL_APP,
  ICON_X,
  ICON_Y,
  MINT,
  PAGE_LINES,
  PICTURE,
  POPUP,
  WINDOW,
} from './defaultViewArtGeometry';

// KAN-1053. The Default view cards' two pictures, soft: the same Chrome, a pointer on Tab Keeper's icon.

const artStyle = css`
  display: block;
  width: 100%;
  height: auto;
`;

const iconOnMint = (
  <MarkOnMint
    cx={ICON_X}
    cy={ICON_Y}
    mintSize={MINT}
    mintTag={{ 'data-art-part': 'mint' }}
    markTag={{ 'data-art-part': 'icon' }}
  />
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
      viewBox={`0 0 ${PICTURE.W} ${PICTURE.H}`}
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
  const top = BELOW_TOOLBAR;
  return (
    <Picture tabKeeperTabActive={false}>
      <g data-art-part="page">
        {LINE_SHARES.slice(0, PAGE_LINES).map((width, i) => (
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
        <SoftBox x={POPUP.X} y={POPUP.Y} w={POPUP.W} h={POPUP.H} radius={6}>
          <g data-art-part="app">
            <SoftAppPanes x={2.5} y={3.5} w={98} h={63} />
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
          x={FULL_APP.X}
          y={FULL_APP.Y}
          w={FULL_APP.W}
          h={FULL_APP.H}
        />
      </g>
    </Picture>
  );
}
