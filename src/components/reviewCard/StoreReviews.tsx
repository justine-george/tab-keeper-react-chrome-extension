import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import { css } from '@emotion/react';
import { useTranslation } from 'react-i18next';

import { useThemeColors } from '../../hooks/useThemeColors';
import { prefersReducedMotion } from '../modals/getStartedMotion';
import { Glyph } from '../common/Glyph';
import { focusRingCss } from '../common/focusRing';
import { STORE_REVIEWS } from '../../utils/constants/storeReviews';
import {
  STRIP,
  reviewAt,
  settledPosition,
  spinEasing,
} from '../../utils/functions/storeReviewCarousel';
import { DURATION, EASE, ICON, RADIUS, TYPE } from '../../styles/scale';

const COUNT = STORE_REVIEWS.length;
// How long each review stays before the next slides in.
export const REVIEW_STEP_MS = 4500;
// The spin passes this many reviews before it lands.
const SPIN_REVIEWS = 3;
const SPIN_MS = 1000;
// How far it runs past the landing review before it settles back.
const SPIN_OVERSHOOT_PX = 10;
const GLIDE_MS = 450;
// A drag shorter than this springs back.
const DRAG_STEP_PX = 40;
// A trackpad swipe is a burst of wheel events; it ends after this long without one.
const SWIPE_END_MS = 200;

/**
 * KAN-1044. The review card's store reviews: a sideways carousel. It arrives
 * with a short spin and lands on `landsOnReview`; then it steps to the next
 * review every REVIEW_STEP_MS, and waits while the pointer or focus is on
 * it. A drag, a sideways trackpad swipe, the arrow keys or a dot move it.
 * Under reduced motion it neither spins nor glides. A click on its stars or
 * its Featured line is `onOpenStore`: the store's reviews page, no rating.
 */
export function StoreReviews({
  landsOnReview,
  onOpenStore,
}: {
  landsOnReview: number;
  onOpenStore: () => void;
}) {
  const COLORS = useThemeColors();
  const { t } = useTranslation();
  const [isStill] = useState(prefersReducedMotion);
  // Always on the landing review, so a screen reader has it from the start; the spin only draws over it.
  const [position, setPosition] = useState(COUNT + landsOnReview);
  const [isSpinning, setIsSpinning] = useState(
    () => !isStill && typeof Element.prototype.animate === 'function'
  );
  const [glides, setGlides] = useState(false);
  const [isPointerOver, setIsPointerOver] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const [dragPx, setDragPx] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const spinRef = useRef<Animation | null>(null);
  const dragFrom = useRef(0);
  const swipeEnds = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const track = trackRef.current;
    if (!isSpinning || track === null) return;
    const home = COUNT + landsOnReview;
    const travel = SPIN_REVIEWS * track.offsetWidth;
    const spin = track.animate(
      [
        { transform: `translateX(${-(home - SPIN_REVIEWS) * 100}%)` },
        { transform: `translateX(${-home * 100}%)` },
      ],
      {
        duration: SPIN_MS,
        // As the card finishes rising.
        delay: parseInt(DURATION.MOVE, 10),
        easing: spinEasing(travel > 0 ? SPIN_OVERSHOOT_PX / travel : 0),
        fill: 'backwards',
      }
    );
    spinRef.current = spin;
    spin.onfinish = () => setIsSpinning(false);
    return () => spin.cancel();
    // The spin is the arrival: once, however the card re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A hand on it ends the spin where it is going.
  const endSpin = () => {
    if (!isSpinning) return;
    spinRef.current?.cancel();
    setIsSpinning(false);
  };
  const moveTo = (to: number) => {
    endSpin();
    setGlides(!isStill);
    setPosition(isStill ? settledPosition(to) : to);
  };
  // One review either way. Settles first at the strip's ends; the settled slot shows the same review.
  const step = (by: number) => {
    const from =
      position + by < 0 || position + by >= STRIP.length
        ? settledPosition(position)
        : position;
    moveTo(from + by);
  };
  const showReview = (review: number) =>
    moveTo(position - reviewAt(position) + review);

  const isWaiting = isSpinning || isPointerOver || hasFocus || dragPx !== null;
  useEffect(() => {
    if (isWaiting) return;
    const next = setTimeout(() => step(1), REVIEW_STEP_MS);
    return () => clearTimeout(next);
  });

  useEffect(
    () => () => {
      if (swipeEnds.current !== null) clearTimeout(swipeEnds.current);
    },
    []
  );

  // After a glide, the same review's slot in the middle lap, so there is always room to move.
  const settle = () => {
    const settled = settledPosition(position);
    if (settled === position) return;
    setGlides(false);
    setPosition(settled);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button'))
      return;
    endSpin();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragFrom.current = event.clientX;
    setDragPx(0);
    setGlides(false);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragPx !== null) setDragPx(event.clientX - dragFrom.current);
  };
  const onPointerEnd = () => {
    if (dragPx === null) return;
    const dragged = dragPx;
    setDragPx(null);
    step(dragged <= -DRAG_STEP_PX ? 1 : dragged >= DRAG_STEP_PX ? -1 : 0);
  };
  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    const isNewSwipe = swipeEnds.current === null;
    if (swipeEnds.current !== null) clearTimeout(swipeEnds.current);
    swipeEnds.current = setTimeout(() => {
      swipeEnds.current = null;
    }, SWIPE_END_MS);
    if (isNewSwipe) step(event.deltaX > 0 ? 1 : -1);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    step(event.key === 'ArrowRight' ? 1 : -1);
  };
  const onBlur = (event: FocusEvent<HTMLDivElement>) =>
    setHasFocus(event.currentTarget.contains(event.relatedTarget));

  const shown = reviewAt(position);
  const box = css`
    margin: 0;
    display: grid;
    gap: 4px;
    padding: 10px 0;
    background: ${COLORS.SECONDARY_COLOR};
    border-left: 3px solid ${COLORS.PANEL_BORDER_COLOR};
  `;
  const viewport = css`
    overflow: hidden;
    touch-action: pan-y;
    user-select: none;
    cursor: ${dragPx === null ? 'grab' : 'grabbing'};
  `;
  const track = css`
    display: flex;
    transition: ${glides ? `transform ${GLIDE_MS}ms ${EASE.OUT}` : 'none'};
  `;
  const slot = css`
    flex: 0 0 100%;
    box-sizing: border-box;
    margin: 0;
    padding: 0 14px;
    display: flex;
    align-items: center;
    line-height: 1.5;
    color: ${COLORS.TEXT_COLOR};
  `;
  // The stars and the Featured line open the store on a click. Not Tab stops: Rate Tab Keeper is the keyboard's way.
  const quietButton = css`
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    cursor: pointer;
  `;
  const stars = css`
    ${quietButton}
    justify-self: start;
    margin: 0 14px;
    letter-spacing: 1px;
    font-size: ${TYPE.SECONDARY};
    color: ${COLORS.TEXT_COLOR};
  `;
  const featured = css`
    ${quietButton}
    justify-self: center;
    margin-top: -4px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: ${TYPE.SECONDARY};
    color: ${COLORS.LABEL_L2_COLOR};
    &:hover > span:last-child {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  `;
  const dots = css`
    display: flex;
    justify-content: center;
  `;
  const dotButton = css`
    width: 14px;
    height: 14px;
    padding: 0;
    border: none;
    background: none;
    display: grid;
    place-items: center;
    cursor: pointer;
    ${focusRingCss(COLORS)}
  `;
  const dotMark = (isCurrent: boolean) => css`
    width: 6px;
    height: 6px;
    border-radius: ${RADIUS.CIRCLE};
    background: ${isCurrent ? COLORS.TEXT_COLOR : COLORS.PANEL_BORDER_COLOR};
  `;

  return (
    <div
      role="group"
      aria-label={t('Reviews on the Chrome Web Store')}
      // Inside the card's polite region: a review changing on its timer is not news.
      aria-live="off"
      css={css`
        display: grid;
        gap: 8px;
      `}
      onMouseEnter={() => setIsPointerOver(true)}
      onMouseLeave={() => setIsPointerOver(false)}
      onFocus={() => setHasFocus(true)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onWheel={onWheel}
    >
      <figure css={box}>
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          css={stars}
          onClick={onOpenStore}
        >
          ★★★★★
        </button>
        <div css={viewport}>
          <div
            ref={trackRef}
            css={track}
            style={{
              transform: `translateX(calc(${-position * 100}% + ${dragPx ?? 0}px))`,
            }}
            onTransitionEnd={settle}
          >
            {STRIP.map((review, i) => (
              <blockquote
                key={i}
                aria-hidden={i === position ? undefined : true}
                css={slot}
              >
                “{review}”
              </blockquote>
            ))}
          </div>
        </div>
      </figure>
      <div css={dots}>
        {STORE_REVIEWS.map((_, review) => (
          <button
            key={review}
            type="button"
            aria-label={t('ReviewNumberOf', {
              number: review + 1,
              count: COUNT,
            })}
            aria-current={review === shown ? 'true' : undefined}
            css={dotButton}
            onClick={() => showReview(review)}
          >
            <span css={dotMark(review === shown)} />
          </button>
        ))}
      </div>
      <button type="button" tabIndex={-1} css={featured} onClick={onOpenStore}>
        <Glyph
          type="verified"
          glyphCss={css`
            font-size: ${ICON.XSMALL};
          `}
          hidesLigatureText
        />
        <span>{t('Featured on the Chrome Web Store')}</span>
      </button>
    </div>
  );
}
