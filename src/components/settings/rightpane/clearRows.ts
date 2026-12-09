import { DURATION, EASE, SPRING } from '../../../styles/scale';
import { lastInputWasKey } from '../../../utils/functions/lastInput';
import { DIALOG_OUT_MS } from '../../common/popoverMotion';
import {
  canAnimate,
  prefersReducedMotion,
} from '../../modals/getStartedMotion';
import { scrollerOf } from './shortcuts/holdReadingItem';

// KAN-1107 (his pick F2). Empty on Recently deleted moves only the rows: they
// fade together where they sit, then their height closes out of sight.

// Halfway through the confirm's own close, so the rows fade through its dim.
const FADE_DELAY_MS = DIALOG_OUT_MS / 2;
const FADE_MS = parseInt(DURATION.MOVE, 10);

/** From a key, under Reduce motion, or with no Web Animations (jsdom), the rows go at once. */
export const clearsAtOnce = (rows: Element): boolean =>
  lastInputWasKey() || prefersReducedMotion() || !canAnimate(rows);

export interface RowsClear {
  /** Every row has faded: the empty state can show. */
  faded: Promise<void>;
  /** Their height has closed, so they can go without anything moving. */
  closed: Promise<void>;
  /** Puts the rows back as they were. Both promises then reject. */
  cancel: () => void;
}

/** Fades `rows`, the block holding every row, where it sits; then closes its height. */
export function clearRows(rows: HTMLElement): RowsClear {
  const height = rows.getBoundingClientRect().height;
  rows.inert = true;
  rows.style.overflow = 'hidden';
  const fade = rows.animate([{ opacity: 1 }, { opacity: 0 }], {
    delay: FADE_DELAY_MS,
    duration: FADE_MS,
    easing: EASE.OUT,
    fill: 'both',
  });
  const close = rows.animate([{ height: `${height}px` }, { height: '0px' }], {
    delay: FADE_DELAY_MS + FADE_MS,
    duration: SPRING.CLOSE.ms,
    easing: SPRING.CLOSE.easing,
    fill: 'both',
  });
  return {
    faded: fade.finished.then(() => undefined),
    closed: close.finished.then(() => undefined),
    cancel: () => {
      fade.cancel();
      close.cancel();
      rows.inert = false;
      rows.style.overflow = '';
    },
  };
}

/** The empty line arrives where it will stay. */
export function fadeInEmptyLine(line: HTMLElement): void {
  line.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: FADE_MS,
    easing: EASE.OUT,
  });
}

/**
 * A pane scrolled down would clamp its scroll as `column` shrinks, dropping
 * the whole section at once. The column keeps just enough height that the
 * scroll stays valid: blank space below the fold, given back as the pane
 * scrolls up and dropped at its top. Returns the let-go.
 */
export function holdScroll(column: HTMLElement): () => void {
  const scroller = scrollerOf(column);
  if (scroller === null || scroller.scrollTop <= 0) return () => undefined;
  const from = scroller.scrollTop;
  const below = scroller.scrollHeight - scroller.clientHeight - from;
  const full = column.getBoundingClientRect().height - below;
  let held = full;
  // Only ever less: what scrolling up gave back is not held again.
  const onScroll = () => {
    if (scroller.scrollTop <= 0) return letGo();
    held = Math.min(held, full - (from - scroller.scrollTop));
    column.style.minHeight = `${held}px`;
  };
  const letGo = () => {
    column.style.minHeight = '';
    scroller.removeEventListener('scroll', onScroll);
  };
  column.style.minHeight = `${held}px`;
  scroller.addEventListener('scroll', onScroll, { passive: true });
  return letGo;
}
