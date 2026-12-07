import { css } from '@emotion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useThemeColors } from '../../hooks/useThemeColors';
import { MARKER_PEN } from '../common/markerPen';
import {
  savePdfPointerPaths,
  type ButtonBox,
  type SheetBox,
} from './savePdfPointerPaths';
import { POINTER_PUSH, pointerPushFrames } from './savePdfPointerPush';
import { canAnimate, prefersReducedMotion } from '../modals/getStartedMotion';

interface Placed {
  button: ButtonBox;
  sheet: SheetBox;
  viewportRight: number;
}

// In document coordinates, so a scrolled page keeps the tip on the button.
const samePlace = (a: Placed, b: Placed): boolean =>
  a.viewportRight === b.viewportRight &&
  a.button.left === b.button.left &&
  a.button.width === b.button.width &&
  a.button.bottom === b.button.bottom &&
  a.sheet.right === b.sheet.right &&
  a.sheet.top === b.sheet.top;

const place = (button: HTMLElement, sheet: HTMLElement): Placed => {
  const b = button.getBoundingClientRect();
  const s = sheet.getBoundingClientRect();
  return {
    button: {
      left: b.left + scrollX,
      width: b.width,
      bottom: b.bottom + scrollY,
    },
    sheet: { right: s.right + scrollX, top: s.top + scrollY },
    viewportRight: innerWidth + scrollX,
  };
};

/**
 * KAN-826. Points from beside the preview sheet at Save as PDF…. Measured
 * from both elements' real boxes, again whenever either changes size or the
 * window does. Inert: no pointer events, hidden from assistive tech, which
 * reaches the button by its name. KAN-1089: pushed taut at the button once,
 * as it first shows, unless the user asks for less motion.
 */
export default function SavePdfPointer({
  button,
  sheet,
}: {
  button: HTMLElement | null;
  sheet: HTMLElement | null;
}) {
  const COLORS = useThemeColors();
  const [placed, setPlaced] = useState<Placed | null>(null);

  useLayoutEffect(() => {
    if (!button || !sheet) return;
    // The same place keeps the same state, so a re-measure that moves
    // nothing does not count as the pointer moving.
    const measure = () => {
      const next = place(button, sheet);
      setPlaced((was) => (was && samePlace(was, next) ? was : next));
    };
    measure();
    addEventListener('resize', measure);
    // As SlidingPair: jsdom has none.
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(measure);
    observer?.observe(button);
    observer?.observe(sheet);
    return () => {
      observer?.disconnect();
      removeEventListener('resize', measure);
    };
  }, [button, sheet]);

  const paths = useMemo(
    () =>
      button && sheet && placed
        ? savePdfPointerPaths(placed.button, placed.sheet, placed.viewportRight)
        : null,
    [button, sheet, placed]
  );

  const lineRef = useRef<SVGPathElement>(null);
  const headRef = useRef<SVGPathElement>(null);
  const push = useRef<Animation[] | null>(null);
  useEffect(() => {
    // Once per page.
    if (!paths || !placed || push.current) return;
    push.current = [];
    if (prefersReducedMotion()) return;
    const frames = pointerPushFrames(paths.curve, paths.angle, placed.sheet);
    const line = lineRef.current;
    const head = headRef.current;
    if (!frames || !line || !head || !canAnimate(line)) return;
    const timing = {
      duration: POINTER_PUSH.DURATION_MS,
      delay: POINTER_PUSH.DELAY_MS,
    };
    const running = [
      line.animate(frames.line, timing),
      head.animate(frames.head, timing),
    ];
    push.current = running;
    // Moved or gone before it ends: its frames are of the old place, so it
    // stops, and a new place pushes afresh. Once it has ended, nothing.
    return () => {
      if (running.every((a) => a.playState === 'finished')) return;
      running.forEach((a) => a.cancel());
      push.current = null;
    };
  }, [paths, placed]);

  if (!paths) return null;

  return (
    <svg
      data-save-pdf-pointer
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={MARKER_PEN.WIDTH}
      strokeLinecap="round"
      strokeLinejoin="round"
      css={css`
        position: absolute;
        left: 0;
        top: 0;
        width: 1px;
        height: 1px;
        overflow: visible;
        pointer-events: none;
        color: ${COLORS.LABEL_L1_COLOR};
      `}
    >
      <path ref={lineRef} data-pointer-line d={paths.line} />
      <path ref={headRef} data-pointer-head d={paths.head} />
    </svg>
  );
}
