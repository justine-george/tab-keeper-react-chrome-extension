import { useLayoutEffect, useRef } from 'react';
import { css } from '@emotion/react';
import { useTranslation } from 'react-i18next';

import Icon from '../common/Icon';
import TabKeeperMark from '../common/TabKeeperMark';
import { MARK_MINT } from '../common/markColours';
import { SOFT } from '../common/softArt';
import { focusRingCss } from '../common/focusRing';
import { useThemeColors } from '../../hooks/useThemeColors';
import { DURATION, ICON, RADIUS } from '../../styles/scale';
import { WELCOME_LOOP } from './welcomeMotion';
import { corners } from '../../styles/corners';

// KAN-1053. B2 at R1 spacing, in px from the mock. The window and the app are one size, tops aligned.
const DRAWING = { WIDTH: 572, HEIGHT: 166 } as const;
const WIN = { X: 34, Y: 12, W: 220, H: 146 } as const;
const APP = { X: 318, Y: 12, W: 220, H: 146 } as const;
// KAN-1059. The picture is the card's cover: a band across its top, the panes rising from its bottom edge and cut off
// by it. The panes keep this inset from the band's top and sides, a narrow card's less; the band shows this much of them.
const PANES = { LEFT: WIN.X, WIDTH: APP.X + APP.W - WIN.X } as const;
const COVER = {
  INSET: 24,
  NARROW_INSET: 16,
  NARROW_BELOW: 400,
  PANE_SHOWN: 0.74,
} as const;
// Play again sits in the gap between the panes, a little below the band's middle.
const GAP_CENTER_X = (WIN.X + WIN.W + APP.X) / 2;
const REPLAY = { SIZE: 28, BELOW_MIDDLE: 4 } as const;
// A card that has not been measured yet (jsdom) shows the cover at its full size.
const COVER_HEIGHT = Math.round(COVER.INSET + WIN.H * COVER.PANE_SHOWN);
// The window's tab strip, from its top edge: 23 below the outline.
const TAB_STRIP_HEIGHT = SOFT.OUTLINE + 23;
const TAB = {
  X: WIN.X + 8,
  Y: WIN.Y + 3,
  W: 58,
  H: 16,
  STEP: 64,
  RADIUS: 4,
} as const;
// The list starts 8 below the search field; each row's content sits 8 into it.
const LIST_TOP = 50;
const ROW_H = WELCOME_LOOP.ROW_PX;
const ROW_PAD = 8;
const HIGHLIGHT = { TOP: 4, BOTTOM: 5 } as const;
// The page's rows: the first 10 below the toolbar's line, the last 10 above the window's bottom.
const WINDOW_ROW = { TOP: 52, STEP: 19 } as const;
const WINDOW_ROW_WIDTHS = [120, 92, 136, 80, 108];
const NEW_ROW_WIDTH = 120;
const SAVED_ROW_WIDTHS = [96, 130];
const SAVE = { RIGHT: 9, TOP: 7, W: 24, H: 16, RADIUS: 4, PLUS: 8 } as const;

// Set by the fit: the outline width, in the drawing's own px; the cover's height; Play again's place.
const OUTLINE_WIDTH_VAR = '--soft-outline-width';
const HEIGHT_VAR = '--welcome-cover-height';
const REPLAY_LEFT_VAR = '--welcome-replay-left';
const REPLAY_TOP_VAR = '--welcome-replay-top';

type Box = { X: number; Y: number; W: number; H: number };

// B2's wordless loop: a window saved, closed and brought back. Still, it shows its end frame.
// An animated hero offers Play again once its loop rests (KAN-464).
// The dialog's first child, reaching across its `sideInset` padding to both edges; the dialog clips its top corners.
export default function WelcomeHero({
  frame,
  sideInset,
  isResting = false,
  onReplay,
}: {
  frame: 'start' | 'end';
  sideInset: number;
  isResting?: boolean;
  onReplay?: () => void;
}) {
  const { t } = useTranslation();
  const COLORS = useThemeColors();
  const isEnd = frame === 'end';
  const heroRef = useRef<HTMLDivElement>(null);
  const drawingRef = useRef<HTMLDivElement>(null);

  // A narrower card (Hello in a small window) shrinks the drawing as one piece, never above 1, and the cover with it.
  useLayoutEffect(() => {
    const hero = heroRef.current;
    const drawing = drawingRef.current;
    if (hero === null || drawing === null) return undefined;
    const fit = () => {
      const width = hero.clientWidth;
      if (width === 0) return;
      const inset =
        width < COVER.NARROW_BELOW ? COVER.NARROW_INSET : COVER.INSET;
      const scale = Math.min(1, (width - 2 * inset) / PANES.WIDTH);
      const left = Math.round(
        (width - PANES.WIDTH * scale) / 2 - PANES.LEFT * scale
      );
      const top = Math.round(inset - WIN.Y * scale);
      const height = Math.round(inset + WIN.H * scale * COVER.PANE_SHOWN);
      drawing.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
      // The outlines shrink with the drawing; drawn this much wider, they stay 1.5px on screen.
      drawing.style.setProperty(OUTLINE_WIDTH_VAR, `${SOFT.OUTLINE / scale}px`);
      hero.style.setProperty(HEIGHT_VAR, `${height}px`);
      hero.style.setProperty(
        REPLAY_LEFT_VAR,
        `${Math.round(left + GAP_CENTER_X * scale - REPLAY.SIZE / 2)}px`
      );
      hero.style.setProperty(
        REPLAY_TOP_VAR,
        `${Math.round((height - REPLAY.SIZE) / 2 + REPLAY.BELOW_MIDDLE)}px`
      );
    };
    fit();
    // The hero's dialog opens after this runs, so fit again once it has a width; jsdom has no ResizeObserver.
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(fit);
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  const replayStyle = css`
    position: absolute;
    left: var(
      ${REPLAY_LEFT_VAR},
      ${Math.round(DRAWING.WIDTH / 2 - REPLAY.SIZE / 2)}px
    );
    top: var(
      ${REPLAY_TOP_VAR},
      ${Math.round((COVER_HEIGHT - REPLAY.SIZE) / 2 + REPLAY.BELOW_MIDDLE)}px
    );
    width: ${REPLAY.SIZE}px;
    height: ${REPLAY.SIZE}px;
    ${corners(RADIUS.CONTROL)}
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background-color: transparent;
    cursor: pointer;
    transition:
      opacity 150ms ease-out,
      visibility 0s,
      background-color ${DURATION.COLOR};
    &:hover {
      background-color: ${COLORS.ICON_HOVER_COLOR};
    }
    &:active {
      background-color: ${COLORS.ICON_ACTIVE_COLOR};
    }
    &:not([data-resting]) {
      opacity: 0;
      visibility: hidden;
      transition:
        opacity 150ms ease-out,
        visibility 0s linear 150ms;
    }
    ${focusRingCss(COLORS)}
  `;
  const heroStyle = css`
    position: relative;
    height: var(${HEIGHT_VAR}, ${COVER_HEIGHT}px);
    margin: 0 -${sideInset}px;
    /* Clipped, not hidden: the panes run past the cover's bottom, and a hidden box can still be scrolled to them. */
    overflow: clip;
    background-color: ${COLORS.SECONDARY_COLOR};
  `;
  const drawingStyle = css`
    position: absolute;
    left: 0;
    top: 0;
    width: ${DRAWING.WIDTH}px;
    height: ${DRAWING.HEIGHT}px;
    transform-origin: 0 0;
  `;
  // The outline is an ::after, painted after the box's contents; Chrome floors a 1.5px border to 1px.
  const outlineOnTop = (radius: number) => css`
    &::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: ${radius}px;
      box-shadow: inset 0 0 0 var(${OUTLINE_WIDTH_VAR}, ${SOFT.OUTLINE}px)
        ${COLORS.PANEL_BORDER_COLOR};
      pointer-events: none;
    }
  `;
  // A box's contents, laid out and clipped inside its outline, as a border's padding box was.
  const insideOutline = (radius: number) => css`
    position: absolute;
    inset: ${SOFT.OUTLINE}px;
    overflow: hidden;
    border-radius: ${radius - SOFT.OUTLINE}px;
  `;
  // A box's fill stops halfway under its outline, so neither of the fill's edges can show beside it wherever the
  // picture lands between pixels: CI's Linux drew a fill's outer edge a quarter pixel past the outline.
  const fillUnderOutline = css`
    box-sizing: border-box;
    padding: calc(var(${OUTLINE_WIDTH_VAR}, ${SOFT.OUTLINE}px) / 2);
    background-clip: content-box;
  `;
  // A top band is the box's own background, so it reaches under the outline: drawn inside it, its clipped edge
  // left a light seam under the outline wherever the picture lands on a fractional pixel.
  const softBox = (box: Box, topBandHeight = 0) => css`
    position: absolute;
    left: ${box.X}px;
    top: ${box.Y}px;
    width: ${box.W}px;
    height: ${box.H}px;
    overflow: hidden;
    border-radius: ${SOFT.RADIUS}px;
    background: ${
      topBandHeight > 0
        ? `linear-gradient(${COLORS.SECONDARY_COLOR} ${topBandHeight}px, ${COLORS.PRIMARY_COLOR} ${topBandHeight}px)`
        : COLORS.PRIMARY_COLOR
    };
    ${fillUnderOutline}
    ${outlineOnTop(SOFT.RADIUS)}
  `;
  const shape = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    radius = h / 2
  ) => css`
    position: absolute;
    left: ${x}px;
    top: ${y}px;
    width: ${w}px;
    height: ${h}px;
    border-radius: ${radius}px;
    background-color: ${color};
  `;
  const dot = (x: number, y: number, color: string, size = 8) =>
    shape(x, y, size, size, color, 2.5);
  const rowContent = (isNew: boolean, width: number) => (
    <>
      <span css={dot(12, ROW_PAD, isNew ? MARK_MINT : COLORS.LABEL_L3_COLOR)} />
      <span css={shape(26, ROW_PAD, width, 5, COLORS.HOVER_COLOR)} />
      <span css={shape(26, ROW_PAD + 9, width * 0.55, 4, COLORS.HOVER_COLOR)} />
    </>
  );
  const rowStyle = (top: number) => css`
    position: absolute;
    left: 0;
    right: 0;
    top: ${top}px;
    height: ${ROW_H}px;
  `;
  const highlight = (color: string) => css`
    position: absolute;
    left: 4px;
    right: 4px;
    top: ${HIGHLIGHT.TOP}px;
    bottom: ${HIGHLIGHT.BOTTOM}px;
    border-radius: ${SOFT.PANE_RADIUS}px;
    background-color: ${color};
  `;
  const hiddenUntilFlashed = css`
    opacity: 0;
  `;
  const saveStyle = css`
    position: absolute;
    right: ${SAVE.RIGHT}px;
    top: ${SAVE.TOP}px;
    width: ${SAVE.W}px;
    height: ${SAVE.H}px;
    border-radius: ${SAVE.RADIUS}px;
    ${outlineOnTop(SAVE.RADIUS)}
  `;
  const saveInner = {
    W: SAVE.W - 2 * SOFT.OUTLINE,
    H: SAVE.H - 2 * SOFT.OUTLINE,
  };
  const markStyle = css`
    position: absolute;
    left: 10px;
    top: 9px;
    display: flex;
  `;
  const searchStyle = css`
    position: absolute;
    left: 9px;
    top: 30px;
    width: ${APP.W - 18}px;
    height: 12px;
    box-sizing: border-box;
    border: 1px solid ${COLORS.HOVER_COLOR};
    border-radius: ${RADIUS.PILL};
  `;
  const tabStyle = (i: number) => css`
    position: absolute;
    left: ${TAB.X + i * TAB.STEP}px;
    top: ${TAB.Y}px;
    width: ${TAB.W}px;
    height: ${TAB.H}px;
    border-radius: ${TAB.RADIUS}px;
    background-color: ${COLORS.PRIMARY_COLOR};
    ${fillUnderOutline}
    ${outlineOnTop(TAB.RADIUS)}
  `;
  // At the end the new session is in the list and the rows below it have made room.
  const newRowFrame = css`
    opacity: ${isEnd ? 1 : 0};
  `;
  const savedRowFrame = isEnd
    ? css`
        transform: translateY(${ROW_H}px);
      `
    : undefined;

  return (
    <div ref={heroRef} data-hero-frame={frame} css={heroStyle}>
      <div
        ref={drawingRef}
        aria-hidden="true"
        data-hero-drawing=""
        css={drawingStyle}
      >
        <div data-hero-part="window" css={softBox(WIN, TAB_STRIP_HEIGHT)}>
          <div css={insideOutline(SOFT.RADIUS)}>
            <span css={shape(8, 28, WIN.W - 34, 8, COLORS.SECONDARY_COLOR)} />
            {[-3.5, 0, 3.5].map((d) => (
              <span
                key={d}
                css={shape(WIN.W - 16, 31 + d, 2.5, 2.5, COLORS.TEXT_COLOR)}
              />
            ))}
            <span css={shape(0, 41, WIN.W, 1, COLORS.HOVER_COLOR, 0)} />
            {WINDOW_ROW_WIDTHS.map((width, i) => (
              <span key={width} data-hero-part="window-row">
                <span
                  css={dot(
                    12,
                    WINDOW_ROW.TOP + i * WINDOW_ROW.STEP,
                    i === 0 ? MARK_MINT : COLORS.LABEL_L3_COLOR
                  )}
                />
                <span
                  css={shape(
                    26,
                    WINDOW_ROW.TOP + 1.5 + i * WINDOW_ROW.STEP,
                    width,
                    5,
                    COLORS.HOVER_COLOR
                  )}
                />
              </span>
            ))}
          </div>
        </div>
        <div data-hero-part="app" css={softBox(APP)}>
          <div css={insideOutline(SOFT.RADIUS)}>
            <span css={markStyle}>
              <TabKeeperMark size="12px" />
            </span>
            <span css={shape(28, 13, 56, 4, COLORS.LABEL_L2_COLOR)} />
            <span data-hero-part="save" css={saveStyle}>
              <span css={insideOutline(SAVE.RADIUS)}>
                <span
                  data-hero-part="save-flash"
                  css={[
                    shape(
                      0,
                      0,
                      saveInner.W,
                      saveInner.H,
                      MARK_MINT,
                      SAVE.RADIUS - SOFT.OUTLINE
                    ),
                    hiddenUntilFlashed,
                  ]}
                />
                <span
                  css={shape(
                    (saveInner.W - SAVE.PLUS) / 2,
                    (saveInner.H - 1.5) / 2,
                    SAVE.PLUS,
                    1.5,
                    COLORS.TEXT_COLOR,
                    1
                  )}
                />
                <span
                  css={shape(
                    (saveInner.W - 1.5) / 2,
                    (saveInner.H - SAVE.PLUS) / 2,
                    1.5,
                    SAVE.PLUS,
                    COLORS.TEXT_COLOR,
                    1
                  )}
                />
              </span>
            </span>
            <span css={searchStyle} />
            <div
              data-hero-part="row-new"
              css={[rowStyle(LIST_TOP), newRowFrame]}
            >
              <span css={highlight(COLORS.SECONDARY_COLOR)} />
              <span
                data-hero-part="row-new-flash"
                css={[highlight(MARK_MINT), hiddenUntilFlashed]}
              />
              {rowContent(true, NEW_ROW_WIDTH)}
            </div>
            {SAVED_ROW_WIDTHS.map((width, i) => (
              <div
                key={width}
                data-hero-part="row"
                css={[rowStyle(LIST_TOP + i * ROW_H), savedRowFrame]}
              >
                {rowContent(false, width)}
              </div>
            ))}
          </div>
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} data-hero-part="tab" css={tabStyle(i)}>
            <span css={insideOutline(TAB.RADIUS)}>
              <span
                css={dot(
                  5,
                  3.5,
                  i === 0 ? MARK_MINT : COLORS.LABEL_L3_COLOR,
                  6
                )}
              />
              <span css={shape(15, 5, 32, 3, COLORS.HOVER_COLOR)} />
            </span>
          </div>
        ))}
      </div>
      {onReplay && frame === 'start' && (
        <button
          type="button"
          css={replayStyle}
          data-resting={isResting ? '' : undefined}
          aria-label={t('Play again')}
          onClick={onReplay}
        >
          <Icon
            type="replay"
            size={ICON.XSMALL}
            color={COLORS.LABEL_L2_COLOR}
          />
        </button>
      )}
    </div>
  );
}
