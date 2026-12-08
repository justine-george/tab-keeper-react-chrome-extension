import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';

import { useDispatch } from 'react-redux';

import { css } from '@emotion/react';
import { useTranslation } from 'react-i18next';

import { useThemeColors } from '../../hooks/useThemeColors';
import { useMacKeys } from '../../hooks/useIsMac';
import { DURATION } from '../../styles/scale';
import { whileKeyNav } from '../common/focusRing';
import {
  setListWidth,
  setOpenNowWidth,
} from '../../redux/slices/settingsDataStateSlice';
import { AppDispatch } from '../../redux/store';
import { RESIZE_KEY_STEP, clampToRange, type WidthRange } from './paneWidths';

// Which pane the grip resizes, and so which line it sits on.
export type ResizablePane = 'list' | 'openNow';

interface PaneResizeGripProps {
  pane: ResizablePane;
  // What to draw and report as aria-valuenow: the drag's live width, or the
  // resting width when none is running. MainContainer computes it once
  // (paneWidths.ts) -- the same number it writes to the grid -- so the grip
  // and the grid can never disagree.
  drawnWidth: number;
  // The width from the stored choices alone: a press starts from here, and
  // so does an arrow key.
  restingWidth: number;
  // This window's range for the pane, beside the other pane as drawn.
  range: WidthRange;
  // Reports each width the drag shows, and null when the drag ends. Keep it
  // stable (a state setter): a new function re-binds the drag's listeners.
  onLiveWidth: (width: number | null) => void;
}

// Where a pointer drag started, and the width it holds now: the width chosen,
// which a window narrowed mid-drag may draw narrower. `widestMax` is the
// largest limit this drag has had, so that narrowing does not cut the choice.
interface Drag {
  pointerId: number;
  startX: number;
  startWidth: number;
  width: number;
  widestMax: number;
}

// The list's grip is on its right edge, so dragging right widens it; Open
// now's is on its left edge, so dragging left does (KAN-321 O1a, KAN-687).
const WIDENS = { list: 1, openNow: -1 } as const;
const WIDEN_KEY = { list: 'ArrowRight', openNow: 'ArrowLeft' } as const;
const NARROW_KEY = { list: 'ArrowLeft', openNow: 'ArrowRight' } as const;
const SAVE = { list: setListWidth, openNow: setOpenNowWidth } as const;

// KAN-1099 G1. The dots' ink: each dot is 3.6px (today's soft-edged dot),
// its centre in px from the 20px box's centre, and swells to a 10px piece
// of the joined bar. The pieces overlap by more than their rounded ends, so
// the bar has no waist where they meet. The line is 2px: 1.74px under the
// box's 1.15x.
const DOT_PX = 3.6;
const PIECE_PX = 10;
const DOT_CENTRES = [-6.5, 0.5, 7.5];
const DOT_SCALE = +(DOT_PX / PIECE_PX).toFixed(4);
const LINE_SCALE_X = +(2 / 1.15 / DOT_PX).toFixed(4);
// The filter's own svg draws nothing and takes no room in the grip.
const filterHostStyle = css`
  position: absolute;
`;
// When the dots melt into the line. Not under a row drag (O1a isolation).
const IN_USE = [
  'html:not([data-dragging]) &:hover',
  whileKeyNav('&:focus-visible'),
  '&[data-active]',
  "html:has([data-coach-mark][data-coach-kind='findAndFit']) &[data-resize-grip]",
];

// KAN-321 O1a and KAN-687. A grip on the line beside a pane: the list's
// right edge, or Open now's left edge. A pointer drag resizes the pane live
// and saves once, on release; the arrow keys save after each press; a
// double-click resets to the default (null). MainContainer renders it only
// in the tab view, outside Settings, where the window leaves a range
// (paneWidths.ts), as a grid item of its own beside the panes -- so a press
// here is inside no RowDragArea list and can never start a row drag. A
// window narrowed past that mid-drag unmounts it, which ends the drag like a
// cancel (the effect's cleanup below).
// KAN-1104. A press melts the dots at once. Hover has already started the melt's
// transitions with its wait, and [data-active]'s zero wait cannot restart them
// (the values do not change), so the press skips what is left of that wait.
// A melt already swelling goes on as it is.
function skipMeltWait(grip: HTMLElement): void {
  if (typeof grip.getAnimations !== 'function') return;
  const waiting = grip
    .getAnimations({ subtree: true })
    .filter((a): a is CSSTransition => a instanceof CSSTransition)
    .map((a) => ({
      a,
      left:
        Number(a.effect?.getTiming().delay ?? 0) - Number(a.currentTime ?? 0),
    }))
    .filter(({ left }) => left > 0);
  const swell = waiting.find(({ a }) => a.transitionProperty === 'scale');
  if (swell === undefined) return;
  for (const { a } of waiting)
    a.currentTime = Number(a.currentTime ?? 0) + swell.left;
}

export default function PaneResizeGrip({
  pane,
  drawnWidth,
  restingWidth,
  range,
  onLiveWidth,
}: PaneResizeGripProps) {
  const { t } = useTranslation();
  const COLORS = useThemeColors();
  const dispatch: AppDispatch = useDispatch();
  const isMac = useMacKeys();

  // Read at each move: a window resized mid-drag re-renders with its range.
  const rangeNow = useRef(range);
  useLayoutEffect(() => {
    rangeNow.current = range;
  }, [range]);

  const drag = useRef<Drag | null>(null);
  const gripRef = useRef<HTMLDivElement>(null);
  const [isResizing, setIsResizing] = useState(false);

  // The drag's listeners live on `window` (RowDragArea's pattern), from the
  // press until the drag ends; the grip holds the pointer's capture
  // (onPointerDown), and an event it captures still bubbles up to them. Every way it ends -- the
  // release, pointercancel, Escape, the window losing focus, or this grip
  // unmounting mid-drag -- runs the same cleanup: listeners off, the root
  // flag off, the live width handed back. Only the release saves (O1a:
  // "saved on release"). pointercancel, the window losing focus and Escape
  // end the drag WITHOUT saving, and the pane goes back to its width from
  // before the press.
  useEffect(() => {
    if (!isResizing) return;
    const root = document.documentElement;
    root.setAttribute('data-resizing', '');

    const end = (save: boolean) => {
      const ended = drag.current;
      drag.current = null;
      // Escape or a lost release ends the drag with the button maybe still
      // down: let the pointer go, so what it is on can hover again.
      const grip = gripRef.current;
      if (ended !== null && grip?.hasPointerCapture(ended.pointerId)) {
        grip.releasePointerCapture(ended.pointerId);
      }
      onLiveWidth(null);
      setIsResizing(false);
      // A press and release that did not move saves nothing, so the two
      // presses of a double-click leave no width behind its reset.
      if (save && ended !== null && ended.width !== ended.startWidth) {
        dispatch(SAVE[pane](ended.width));
      }
    };

    // KAN-333. Only the pointer that pressed drives the drag: a second touch does nothing.
    const isDragPointer = (event: PointerEvent) =>
      event.pointerId === drag.current?.pointerId;

    const onMove = (event: PointerEvent) => {
      const current = drag.current;
      if (current === null || !isDragPointer(event)) return;
      // KAN-332. The button is up, so the release was lost: a native menu can swallow it. Nothing the user chose is left to save.
      if ((event.buttons & 1) === 0) {
        end(false);
        return;
      }
      const { min, max } = rangeNow.current;
      current.widestMax = Math.max(current.widestMax, max);
      current.width = clampToRange(
        current.startWidth + WIDENS[pane] * (event.clientX - current.startX),
        { min, max: current.widestMax }
      );
      onLiveWidth(current.width);
    };
    const onUp = (event: PointerEvent) => {
      if (isDragPointer(event)) end(true);
    };
    const onCancel = (event: PointerEvent) => {
      if (isDragPointer(event)) end(false);
    };
    const onBlur = () => end(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Consumed here, so Chrome must not also close the popup.
      event.preventDefault();
      end(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKey);
      root.removeAttribute('data-resizing');
      // Also on an unmount mid-drag, which reaches no end(): the grid must
      // not keep a width nobody is dragging.
      onLiveWidth(null);
    };
  }, [isResizing, dispatch, onLiveWidth, pane]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // A Mac's Ctrl+press is a right-click (KAN-332, the row drag's KAN-708 rule).
    if (event.button !== 0 || (isMac && event.ctrlKey)) return;
    if (drag.current !== null) return;
    // No text selection starts under the press.
    event.preventDefault();
    // KAN-1019. Captured, nothing the pointer crosses takes a hover until the release.
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: restingWidth,
      width: restingWidth,
      widestMax: range.max,
    };
    skipMeltWait(event.currentTarget);
    setIsResizing(true);
  };

  // The key toward the pane's far edge widens it. A press at a limit
  // changes nothing, so it saves nothing: at a window's clamped max, saving
  // the shown width would overwrite the stored one, and widening the window
  // would no longer bring it back (O1a, "the stored width is kept"). The key
  // is taken either way.
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    let step: number;
    if (event.key === WIDEN_KEY[pane]) step = RESIZE_KEY_STEP;
    else if (event.key === NARROW_KEY[pane]) step = -RESIZE_KEY_STEP;
    else return;
    event.preventDefault();
    const next = clampToRange(restingWidth + step, range);
    if (next !== restingWidth) dispatch(SAVE[pane](next));
  };

  const onDoubleClick = () => {
    dispatch(SAVE[pane](null));
  };

  // KAN-747. Fills the 8px gap between the panes and 2px past each side,
  // so it never reaches the boxes inside them.
  const placement =
    pane === 'list'
      ? css`
          grid-area: sessions;
          justify-self: end;
          margin-right: -2px;
        `
      : css`
          grid-area: active-session;
          justify-self: start;
          margin-left: -2px;
        `;

  // One grip per pane, so the pane names its filter.
  const gooId = `grip-goo-${pane}`;

  const gripStyle = css`
    width: 12px;
    height: 100vh;
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: col-resize;
    /* The ring goes round the dots below, not this full-height strip. */
    outline: none;
    touch-action: none;
    /* The grown ink runs past the page's ends; unclipped it made the page
       scroll, and a scrollbar flickered in and out under the hover. */
    overflow-y: clip;

    /* KAN-790. Three dots, not KAN-747's pill, which read as the scrollbar
       beside it. LABEL_L3, the lightest grey still 3:1 on the pane; 1.15x and
       in the text colour while in use. The box holds the focus ring; the
       dots are drawn in its currentColor by the ink layer inside it. */
    & > span {
      width: 4px;
      height: 20px;
      color: ${COLORS.LABEL_L3_COLOR};
      position: relative;
      z-index: 1;
      /* Grown by transform, not height: a height that animates re-lays out
         the page each frame, and the toast stack's hover flickered with it. */
      transition:
        transform ${DURATION.MOVE},
        color ${DURATION.COLOR};
      @media (prefers-reduced-motion: reduce) {
        transition: none;
      }
    }

    &:hover,
    ${whileKeyNav('&:focus-visible')}, &[data-active] {
      & > span {
        transform: scale(1.15);
        color: ${COLORS.TEXT_COLOR};
      }
    }

    /* KAN-1099 G1. While in use the three dots melt into a 2px line down the
       gap's full height (KAN-791's line): they swell into one bar, then the
       bar runs to both ends. The layer is the gap's height, centred on the
       box; its filter blurs the ink and cuts it back to a hard edge, so bars
       that near each other join with a liquid neck. */
    & > span > b {
      position: absolute;
      left: -4px;
      width: 12px;
      top: calc(10px - 50vh);
      height: 100vh;
      filter: url(#${gooId});
      pointer-events: none;
    }
    /* Each dot is its piece of the joined bar, squashed to a dot by scale,
       so the swell moves in sub-pixel steps. */
    & > span > b > i {
      position: absolute;
      left: calc(50% - ${DOT_PX / 2}px);
      width: ${DOT_PX}px;
      border-radius: ${DOT_PX / 2}px;
      background-color: currentColor;
      scale: 1 ${DOT_SCALE};
      /* Layers of their own at all times: painted into the page, the
         filtered dots came out wider and soft until a motion began. */
      will-change: transform;
      transition:
        scale var(--fuse-ms) ease-in-out var(--fuse-wait),
        top var(--run-ms) ease-in-out var(--run-wait),
        bottom var(--run-ms) ease-in-out var(--run-wait),
        transform var(--run-ms) ease-in-out var(--run-wait),
        background-color var(--run-ms) ease-in-out var(--run-wait);
    }
    ${DOT_CENTRES.map(
      (c, i) => `    & > span > b > i:nth-child(${i + 1}) {
      top: calc(50% + ${c - PIECE_PX / 2}px);
      bottom: calc(50% - ${c + PIECE_PX / 2}px);
    }`
    ).join('\n')}
    /* Leaving: the line runs back first, then the bar beads into dots. A
       melt cut short reverses from where it is. KAN-1104: the quicker melt
       (his pick), 100ms swell and 140ms run. */
    --fuse-ms: 100ms;
    --fuse-wait: 80ms;
    --run-ms: 140ms;
    --run-wait: 0ms;
    /* Hover waits 300ms, so a pointer crossing the gap draws nothing. */
    &:hover {
      --fuse-ms: 100ms;
      --fuse-wait: ${DURATION.HOVER_INTENT};
      --run-ms: 140ms;
      --run-wait: calc(${DURATION.HOVER_INTENT} + 100ms);
    }
    /* After :hover: keyboard focus, a drag and the tour's search step
       (KAN-900, Open now's grip as the edge to drag) melt at once. A press
       after a hover also skips the wait the hover started (skipMeltWait). */
    ${whileKeyNav('&:focus-visible')}, &[data-active],
    html:has([data-coach-mark][data-coach-kind='findAndFit']) &[data-resize-grip] {
      --fuse-wait: 0ms;
      --run-wait: 120ms;
    }
    /* Reduce motion drops the melt, not the wait. */
    @media (prefers-reduced-motion: reduce) {
      --fuse-ms: 0ms;
      --run-ms: 0ms;
      --fuse-wait: 0ms;
      --run-wait: 0ms;
      &:hover {
        --fuse-ms: 0ms;
        --run-ms: 0ms;
        --fuse-wait: ${DURATION.HOVER_INTENT};
        --run-wait: ${DURATION.HOVER_INTENT};
      }
      ${whileKeyNav('&:focus-visible')}, &[data-active],
      html:has([data-coach-mark][data-coach-kind='findAndFit']) &[data-resize-grip] {
        --fuse-wait: 0ms;
        --run-wait: 0ms;
      }
    }
    /* Drawn, all three pieces run the gap's length. Overlapping only at the
       joints, their doubled edge ink read wider there through the filter. */
    ${IN_USE.map((s) => `${s} > span > b > i`).join(',\n    ')} {
      top: 0;
      bottom: 0;
      scale: 1 1;
      transform: scaleX(${LINE_SCALE_X});
      background-color: color-mix(
        in srgb,
        ${COLORS.TEXT_COLOR} 40%,
        ${COLORS.PRIMARY_COLOR}
      );
    }
    /* The app's ring (dialogButtons.ts): 2px of TEXT_COLOR. */
    ${whileKeyNav('&:focus-visible > span')} {
      outline: 2px solid ${COLORS.TEXT_COLOR};
      outline-offset: 1px;
    }
    /* A row drag passing over the grip does not light it (O1a isolation),
       nor melt it (IN_USE). The cursor already stays grabbing: [data-dragging] * in App.css.
       html, not :root: Emotion reads a selector that starts with a colon as
       one on this element, and wrote ".css-x:root[data-dragging] .css-x",
       which matches nothing. */
    html[data-dragging] &:hover {
      & > span {
        transform: none;
        color: ${COLORS.LABEL_L3_COLOR};
      }
    }
  `;

  return (
    <div
      ref={gripRef}
      css={[placement, gripStyle]}
      // Open now's marker predates the list's grip: the tour and its specs
      // find Open now's grip by it.
      data-resize-grip={pane === 'openNow' ? '' : undefined}
      data-list-resize-grip={pane === 'list' ? '' : undefined}
      data-active={isResizing ? '' : undefined}
      role="separator"
      aria-orientation="vertical"
      aria-label={
        pane === 'list'
          ? t('Resize the saved sessions list')
          : t('Resize Open now')
      }
      aria-valuenow={drawnWidth}
      aria-valuemin={range.min}
      aria-valuemax={range.max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={onDoubleClick}
    >
      <span>
        <b>
          <i />
          <i />
          <i />
        </b>
      </span>
      <svg width="0" height="0" aria-hidden="true" css={filterHostStyle}>
        <filter
          id={gooId}
          x="-100%"
          y="0"
          width="300%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.1" result="blur" />
          <feColorMatrix
            in="blur"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -6"
            result="goo"
          />
          <feComposite in="SourceGraphic" in2="goo" operator="atop" />
        </filter>
      </svg>
    </div>
  );
}
