import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { css } from '@emotion/react';

import { focusRingCss, focusRingOnTextGroundCss } from './focusRing';
import { slidingPairColors } from './slidingPairColors';
import { useThemeColors } from '../../hooks/useThemeColors';
import { corners } from '../../styles/corners';
import { squircleRect } from '../../styles/squirclePath';
import { DURATION, RADIUS, TYPE } from '../../styles/scale';

/** One half of a PictureCardPair. */
export interface PictureCardChoice {
  key: string;
  isPressed: boolean;
  label: string;
  caption: string;
  art: ReactNode;
  /** Drawn over the picture, placed in its box; its words (`text`) join the half's description. */
  marker?: { node: ReactNode; text: string };
  onPress: () => void;
}

/** The seen gap between the knob and the frame's border, and between it and the line between the halves. */
const KNOB_GAP = 2;
const BORDER = 1;

/**
 * KAN-1082. Two picture cards as one switch: the default view cards (KAN-7 §5, KAN-749).
 *
 * One frame, a line between the halves, and a knob under the pressed half's name that slides to the other half, as
 * SlidingPair's does. Each half is a real toggle button (`aria-pressed`) with its picture, name and caption; over the
 * name strips lies an `aria-hidden` copy of both in the knob's colours, clipped to the pressed half's strip with
 * squircle corners. Moving the clip is the slide.
 *
 * As SlidingPair, a toggle to a POINTER: clicking the pressed half picks the other one. Not to the keyboard (KAN-225):
 * activating a pressed toggle button announces nothing, so it changes nothing.
 *
 * The clip is KNOB_GAP from the frame's border on each side it meets and from the line, and its corner is the
 * border's inner curve less that gap, so the knob's curve runs parallel to the frame's.
 */
export default function PictureCardPair({
  choices,
}: {
  choices: readonly [PictureCardChoice, PictureCardChoice];
}) {
  const COLORS = useThemeColors();
  const colors = slidingPairColors(COLORS);
  const id = useId();
  const on = choices.findIndex((c) => c.isPressed);

  const knob = useRef<HTMLSpanElement>(null);
  const strips = useRef<(HTMLSpanElement | null)[]>([]);
  const [clip, setClip] = useState<string>();
  // Off until the first measured clip has painted, so the knob does not slide in when the page opens.
  const [moving, setMoving] = useState(false);

  // Measured, never assumed: the strip's top moves with the picture's height, the language and the text size.
  useLayoutEffect(() => {
    const measure = () => {
      const layer = knob.current;
      const strip = strips.current[on];
      if (!layer || !strip) return;
      // The frame dips while pressed, which is when a press re-measures, and a rect is transformed: so sizes come
      // from the layout, and the strip's offset is divided back by the layer's current scale.
      const { width, height } = getComputedStyle(layer);
      const w = parseFloat(width);
      const h = parseFloat(height);
      const layerBox = layer.getBoundingClientRect();
      const scale = layerBox.height / h;
      if (!scale) return;
      const top = (strip.getBoundingClientRect().top - layerBox.top) / scale;
      // The line between the halves is the first pixel of the second half.
      const box =
        on === 0
          ? { left: KNOB_GAP, right: w / 2 - KNOB_GAP }
          : { left: w / 2 + BORDER + KNOB_GAP, right: w - KNOB_GAP };
      const outline = squircleRect(
        { ...box, top, bottom: h - KNOB_GAP },
        parseFloat(RADIUS.PICTURE_SWITCH_KNOB)
      );
      setClip(`path("${outline}")`);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    if (knob.current) observer.observe(knob.current);
    strips.current.forEach((strip) => strip && observer.observe(strip));
    return () => observer.disconnect();
  }, [on]);

  useEffect(() => {
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setMoving(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, []);

  const frameStyle = css`
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: auto auto;
    /* Setup's width at 16px; the full view's pane is wider than the cards need. */
    max-width: 36rem;
    font-size: ${TYPE.BODY};
    border: ${BORDER}px solid ${COLORS.CONTROL_BORDER_COLOR};
    ${corners(RADIUS.DIALOG)}
    overflow: hidden;
    background-color: ${COLORS.PRIMARY_COLOR};
    /* The small switch's press: the whole control dips. */
    transition: transform ${DURATION.COLOR} ease-out;
    &:active {
      transform: scale(0.985);
    }
    @media (prefers-reduced-motion: reduce) {
      transition: none;
      &:active {
        transform: none;
      }
    }
    /* The line between the halves, the panel line as the small switch's frame (KAN-1078). */
    &::before {
      content: '';
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      width: ${BORDER}px;
      background-color: ${COLORS.PANEL_BORDER_COLOR};
      z-index: 1;
    }
    /* KAN-671 A. The pressed half's strip is under the knob, which is the ring's colour, so its ring is drawn there
       on the knob's copy of that half, in the page's colour; the knob's clip shows it only over the knob. */
    ${choices
      .map((_, i) =>
        focusRingOnTextGroundCss(
          COLORS,
          `&:has(> button:nth-of-type(${i + 1})[aria-pressed='true']:focus-visible) > [data-picture-knob] > span:nth-of-type(${i + 1})`
        )
      )
      .join('')}
  `;
  // The frame's inner curve on the corners a half touches, so its hover fill and its focus ring, 4px in, follow the
  // frame -- and the ring runs 2px inside the knob's curve.
  const inner = `calc(${RADIUS.DIALOG} - ${BORDER}px)`;
  const halfCorners = (i: number) =>
    corners(
      i === 0
        ? `${inner} ${RADIUS.SQUARE} ${RADIUS.SQUARE} ${inner}`
        : `${RADIUS.SQUARE} ${inner} ${inner} ${RADIUS.SQUARE}`
    );
  // Both rows of the frame, so every half's picture and strip line up with the other's.
  const halfStyle = css`
    grid-row: 1 / span 2;
    display: grid;
    grid-template-rows: subgrid;
    margin: 0;
    padding: 0;
    border: 0;
    text-align: left;
    cursor: pointer;
    font: inherit;
    color: ${COLORS.TEXT_COLOR};
    background: transparent;
    ${focusRingCss(COLORS)}
    @media (hover: hover) and (pointer: fine) {
      &:not([aria-pressed='true']):hover {
        background-color: ${COLORS.ICON_HOVER_COLOR};
      }
    }
  `;
  const artStyle = css`
    display: block;
    padding: 12px;
  `;
  // The picture's own box, so a marker can be placed in the picture's terms.
  const pictureStyle = css`
    display: block;
    position: relative;
  `;
  const hiddenTextStyle = css`
    display: none;
  `;
  const stripStyle = css`
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-width: 0;
    padding: 6px 12px;
    /* Holds two lines, so a short name and caption still fill the knob. */
    min-height: 3rem;
  `;
  const captionStyle = (onKnob: boolean) => css`
    font-size: ${TYPE.SECONDARY};
    line-height: 1.35;
    color: ${onKnob ? colors.labelOnKnob : COLORS.LABEL_L1_COLOR};
  `;
  // Laid out as the frame is, so each copy lies exactly over its half.
  const knobStyle = css`
    grid-column: 1 / -1;
    grid-row: 1 / span 2;
    display: grid;
    grid-template-columns: subgrid;
    grid-template-rows: subgrid;
    z-index: 2;
    pointer-events: none;
    background-color: ${colors.knob};
    color: ${colors.labelOnKnob};
    ${moving ? `transition: clip-path ${DURATION.MOVE} ease-out;` : ''}
    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  `;
  const knobHalfStyle = css`
    grid-row: 1 / span 2;
    display: grid;
    grid-template-rows: subgrid;
  `;

  const words = (choice: PictureCardChoice, i: number, onKnob: boolean) => (
    <span
      data-card-label={onKnob ? undefined : ''}
      ref={
        onKnob
          ? undefined
          : (el) => {
              strips.current[i] = el;
            }
      }
      css={stripStyle}
    >
      <span id={onKnob ? undefined : `${id}-${i}-label`}>{choice.label}</span>
      <span
        id={onKnob ? undefined : `${id}-${i}-caption`}
        data-card-caption={onKnob ? undefined : ''}
        css={captionStyle(onKnob)}
      >
        {choice.caption}
      </span>
    </span>
  );

  return (
    <div css={frameStyle} data-picture-card-pair>
      {choices.map((choice, i) => (
        <button
          key={choice.key}
          type="button"
          aria-pressed={choice.isPressed}
          aria-labelledby={`${id}-${i}-label`}
          aria-describedby={
            choice.marker
              ? `${id}-${i}-caption ${id}-${i}-marker`
              : `${id}-${i}-caption`
          }
          css={[halfStyle, css(halfCorners(i))]}
          style={{ gridColumn: i + 1 }}
          onClick={(e) => {
            if (!choice.isPressed) return choice.onPress();
            // A click synthesised from Enter, Space or a screen reader has `detail === 0`; a pointer's is its count.
            if (e.detail !== 0) choices[1 - i].onPress();
          }}
        >
          <span aria-hidden="true" css={artStyle}>
            <span css={pictureStyle}>
              {choice.art}
              {choice.marker?.node}
            </span>
          </span>
          {choice.marker && (
            <span id={`${id}-${i}-marker`} css={hiddenTextStyle}>
              {choice.marker.text}
            </span>
          )}
          {words(choice, i, false)}
        </button>
      ))}
      <span
        ref={knob}
        aria-hidden="true"
        data-picture-knob={choices[on]?.key}
        css={knobStyle}
        // Hidden until measured, and while nothing is pressed.
        style={{ clipPath: on >= 0 && clip ? clip : 'inset(50%)' }}
      >
        {choices.map((choice, i) => (
          <span
            key={choice.key}
            css={[knobHalfStyle, css(halfCorners(i))]}
            style={{ gridColumn: i + 1 }}
          >
            <span />
            {words(choice, i, true)}
          </span>
        ))}
      </span>
    </div>
  );
}
