import type { ReactNode } from 'react';

import {
  LINE_WIDTHS,
  MintSquare,
  PinShape,
  Pointer,
  PuzzleShape,
  SoftBox,
  SoftChrome,
  TAB_STRIP,
  TOOLBAR_ROW,
  markAt,
  pointerTipFor,
} from '../common/softArt';
import { toolbarAppName } from '../../utils/functions/toolbarPin';
import { useThemeColors } from '../../hooks/useThemeColors';

// KAN-1053. The three pin-guide steps: soft Chrome windows, one height, so the captions line up.

const VIEW = { W: 236, H: 104 } as const;
const WINDOW = { X: 10, Y: 8, W: 216, H: 88 } as const;
const MINT = 14;
const ROW_Y = TAB_STRIP + TOOLBAR_ROW / 2;
const PUZZLE_X = WINDOW.W - 24;
const TAB_KEEPER_X = PUZZLE_X - 18;
const PAGE_LINES = 5;
// The extensions menu hangs under the puzzle piece, right edge 6 in from the window's.
const MENU = {
  W: 142,
  H: 50,
  RADIUS: 6,
  TOP: TAB_STRIP + TOOLBAR_ROW + 3,
} as const;
const MENU_X = WINDOW.W - MENU.W - 6;
// Local to the menu: the pin column, and the two rows.
const PIN_X = MENU.W - 12;
const OTHER_ROW_Y = 22;
const TAB_KEEPER_ROW_Y = 36;

function Picture({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${VIEW.W} ${VIEW.H}`}
      width="100%"
      style={{ display: 'block' }}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

function PageLines() {
  const C = useThemeColors();
  return (
    <>
      {Array.from({ length: PAGE_LINES }, (_, i) => (
        <rect
          key={i}
          x="10"
          y={TAB_STRIP + TOOLBAR_ROW + 10 + i * 10}
          width={90 * LINE_WIDTHS[i]}
          height="4"
          rx="2"
          fill={C.HOVER_COLOR}
        />
      ))}
    </>
  );
}

function PuzzlePiece({ mint }: { mint: boolean }) {
  const C = useThemeColors();
  return (
    <>
      {mint && (
        <g data-toolbar-part="mint">
          <MintSquare cx={PUZZLE_X} cy={ROW_Y} size={MINT} />
        </g>
      )}
      <g data-toolbar-part="puzzle">
        <PuzzleShape cx={PUZZLE_X} cy={ROW_Y} size={10} color={C.TEXT_COLOR} />
      </g>
    </>
  );
}

function PointerAt({ cx, cy }: { cx: number; cy: number }) {
  const { tipX, tipY } = pointerTipFor(WINDOW.X + cx, WINDOW.Y + cy, MINT);
  return (
    <g data-toolbar-part="pointer">
      <Pointer tipX={tipX} tipY={tipY} />
    </g>
  );
}

export function PuzzleStepArt() {
  return (
    <Picture>
      <SoftChrome
        x={WINDOW.X}
        y={WINDOW.Y}
        w={WINDOW.W}
        h={WINDOW.H}
        tabKeeperTabActive={false}
        icons={[{ at: PUZZLE_X, node: <PuzzlePiece mint /> }]}
      >
        <PageLines />
      </SoftChrome>
      <PointerAt cx={PUZZLE_X} cy={ROW_Y} />
    </Picture>
  );
}

function ExtensionsMenu() {
  const C = useThemeColors();
  return (
    <g data-toolbar-part="menu">
      <SoftBox
        x={MENU_X}
        y={MENU.TOP}
        w={MENU.W}
        h={MENU.H}
        radius={MENU.RADIUS}
      >
        <rect
          x="8"
          y="7"
          width="40"
          height="3.5"
          rx="1.75"
          fill={C.LABEL_L2_COLOR}
        />
        <rect
          x="8"
          y={OTHER_ROW_Y - 3}
          width="6"
          height="6"
          rx="1.5"
          fill={C.LABEL_L3_COLOR}
        />
        <rect
          x="19"
          y={OTHER_ROW_Y - 1.5}
          width="70"
          height="3"
          rx="1.5"
          fill={C.HOVER_COLOR}
        />
        <g data-toolbar-part="other-pin">
          <PinShape
            cx={PIN_X}
            cy={OTHER_ROW_Y}
            size={9}
            color={C.LABEL_L3_COLOR}
          />
        </g>
        {markAt(7, TAB_KEEPER_ROW_Y - 4, 8)}
        <foreignObject
          x="19"
          y={TAB_KEEPER_ROW_Y - 6}
          width={PIN_X - 32}
          height="12"
        >
          <div
            data-pin-app-name
            style={{
              fontSize: '8.5px',
              lineHeight: '12px',
              fontWeight: 500,
              color: C.TEXT_COLOR,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {toolbarAppName()}
          </div>
        </foreignObject>
        <g data-toolbar-part="mint">
          <MintSquare cx={PIN_X} cy={TAB_KEEPER_ROW_Y} size={MINT} />
        </g>
        <g data-toolbar-part="pin">
          <PinShape
            cx={PIN_X}
            cy={TAB_KEEPER_ROW_Y}
            size={10}
            color={C.TEXT_COLOR}
          />
        </g>
      </SoftBox>
    </g>
  );
}

export function PinStepArt() {
  return (
    <Picture>
      <SoftChrome
        x={WINDOW.X}
        y={WINDOW.Y}
        w={WINDOW.W}
        h={WINDOW.H}
        tabKeeperTabActive={false}
        icons={[{ at: PUZZLE_X, node: <PuzzlePiece mint={false} /> }]}
      >
        <PageLines />
        <ExtensionsMenu />
      </SoftChrome>
      <PointerAt cx={MENU_X + PIN_X} cy={MENU.TOP + TAB_KEEPER_ROW_Y} />
    </Picture>
  );
}

export function PinnedStepArt() {
  return (
    <Picture>
      <SoftChrome
        x={WINDOW.X}
        y={WINDOW.Y}
        w={WINDOW.W}
        h={WINDOW.H}
        tabKeeperTabActive={false}
        icons={[
          {
            at: TAB_KEEPER_X,
            node: (
              <>
                <g data-toolbar-part="mint">
                  <MintSquare cx={TAB_KEEPER_X} cy={ROW_Y} size={MINT} />
                </g>
                <g data-toolbar-part="tab-keeper">
                  {markAt(TAB_KEEPER_X - 5, ROW_Y - 5, 10)}
                </g>
              </>
            ),
          },
          { at: PUZZLE_X, node: <PuzzlePiece mint={false} /> },
        ]}
      >
        <PageLines />
      </SoftChrome>
    </Picture>
  );
}
