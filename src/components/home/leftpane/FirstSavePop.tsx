import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useDispatch, useSelector } from 'react-redux';

import { css } from '@emotion/react';

import { setFirstSavePopping } from '../../../redux/slices/globalStateSlice';
import type { RootState } from '../../../redux/store';
import { DURATION, EASE } from '../../../styles/scale';
import {
  popPieces,
  type PopPiece,
} from '../../../utils/functions/firstSavePop';
import {
  canAnimate,
  prefersReducedMotion,
} from '../../modals/getStartedMotion';
import { MARK_BODY_PATH, MARK_RADIUS } from '../../common/markShape';
import { COACH_LAYER } from '../../tour/coachLayers';
import { SAVE_SEGMENT_WIDTH } from './saveSegment';
import type { PopOrigin } from './headerSave';

// A 0×0 point at the save button's centre: the pieces fly out from it, over the panes,
// and over the tour's dim (under its card) when the save is the tour's own.
const anchorStyle = css`
  position: absolute;
  left: calc(${SAVE_SEGMENT_WIDTH} / 2);
  top: 50%;
  width: 0;
  height: 0;
  overflow: visible;
  z-index: ${COACH_LAYER.DIM + 1};
  pointer-events: none;
`;

// KAN-1038 P1. Pressed elsewhere: the same 0×0 point, fixed at that control's centre, over every pane.
const pointStyle = (at: PopOrigin) => css`
  position: fixed;
  left: ${at.x}px;
  top: ${at.y}px;
  width: 0;
  height: 0;
  overflow: visible;
  z-index: ${COACH_LAYER.DIM + 1};
  pointer-events: none;
`;

const pieceStyle = (p: PopPiece) => css`
  position: absolute;
  left: ${-p.width / 2}px;
  top: ${-p.height / 2}px;
  width: ${p.width}px;
  height: ${p.height}px;
`;

// TabKeeperMark's floppy without its tile, in the mark's colours.
function Disk() {
  const body = MARK_BODY_PATH;
  return (
    <svg viewBox="0 0 128 128" width="100%" height="100%" focusable="false">
      <path d={body} transform="translate(1.7 3.6)" fill="#253038" />
      <path d={body} fill="#445562" />
      <rect
        x="32.8"
        y="12.9"
        width="58.4"
        height="34.7"
        rx={MARK_RADIUS.SHUTTER}
        fill="#f4eae2"
      />
      <rect
        x="71.3"
        y="18.4"
        width="15.3"
        height="26.6"
        rx={MARK_RADIUS.SLOT}
        fill="#20292e"
      />
      <rect
        x="32.9"
        y="64.8"
        width="62.5"
        height="47"
        rx={MARK_RADIUS.LABEL}
        fill="#f4eae2"
      />
      <path fill="#d09263" d="M42.9 87.1h42.8v7.5H42.9zm0 12h42.8v7.3H42.9z" />
    </svg>
  );
}

const ms = (duration: string) => parseFloat(duration);

// Transform and opacity only, on the compositor (KAN-828): the travel eases to a stop, the fade ends it.
function play(el: Element, p: PopPiece): Animation[] {
  const total = ms(DURATION.FIRST_SAVE_POP);
  const fade = ms(DURATION.FIRST_SAVE_POP_FADE);
  return [
    el.animate(
      [
        { transform: 'translate(0, 0) rotate(0turn)' },
        { transform: `translate(${p.dx}px, ${p.dy}px) rotate(${p.turn}turn)` },
      ],
      { duration: total, easing: EASE.OUT, fill: 'forwards' }
    ),
    el.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: fade,
      delay: total - fade,
      fill: 'forwards',
    }),
  ];
}

// KAN-875. The first session saved on this device pops floppy disks from the save button.
// `from`: the pressed control's centre when another control saved; null pops at the header save.
export default function FirstSavePop({
  from = null,
}: {
  from?: PopOrigin | null;
}) {
  const dispatch = useDispatch();
  const pops = useSelector(
    (state: RootState) => state.globalState.firstSavePops
  );
  // A page that opens after the first save has nothing to celebrate.
  const [played, setPlayed] = useState(pops);
  // The pieces and where they burst from, frozen as the pop starts: a later `from` never moves it.
  const [pop, setPop] = useState<{
    pieces: PopPiece[];
    from: PopOrigin | null;
  } | null>(null);
  const pieces = pop?.pieces ?? null;
  const ref = useRef<HTMLSpanElement>(null);
  if (pops !== played) {
    setPlayed(pops);
    // No Web Animations (jsdom, or an old engine): no pop, and nothing held.
    if (pops > played && !prefersReducedMotion() && canAnimate(document.body)) {
      setPop({ pieces: popPieces(Math.random), from });
    }
  }

  useEffect(() => {
    const els = [...(ref.current?.querySelectorAll('[data-pop-piece]') ?? [])];
    if (!pieces || els.length === 0) return;
    dispatch(setFirstSavePopping(true));
    let isPlaying = true;
    const running = els.flatMap((el, i) => play(el, pieces[i]));
    Promise.all(running.map((a) => a.finished)).then(
      () => {
        if (isPlaying) setPop(null);
      },
      // Cancelled: the cleanup below already let the card go.
      () => {}
    );
    return () => {
      isPlaying = false;
      running.forEach((a) => a.cancel());
      dispatch(setFirstSavePopping(false));
    };
  }, [dispatch, pieces]);

  if (!pop) return null;
  const burst = (
    <span
      ref={ref}
      data-first-save-pop=""
      aria-hidden="true"
      css={pop.from ? pointStyle(pop.from) : anchorStyle}
    >
      {pop.pieces.map((p, i) => (
        <span key={i} data-pop-piece={p.kind} css={pieceStyle(p)}>
          {p.kind === 'disk' ? (
            <Disk />
          ) : (
            <span
              css={css`
                display: block;
                width: 100%;
                height: 100%;
                background: ${p.colour};
              `}
            />
          )}
        </span>
      ))}
    </span>
  );
  return pop.from ? createPortal(burst, document.body) : burst;
}
