// KAN-350. Drives a carry while the pointer is outside every area that can
// take it, and draws the card that follows the pointer (D1 A). KAN-354: it
// also draws a saved list's drag card (dragCard.ts) before any carry, in the
// same element, which it only draws: the drag's own area moves it.
//
// Mounted once, in MainContainer, outside every pane: a carry exists because
// the area it started in may unmount mid-gesture, so what finishes it must not
// be able to.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux';

import { css } from '@emotion/react';

import type { LigatureIconName } from '../common/iconNames';
import { useThemeColors } from '../../hooks/useThemeColors';
import { useSavedSearch } from '../../hooks/useSavedSearch';
import { ICON, RADIUS } from '../../styles/scale';
import { isItemStillThere, sourceSessionIdOf } from '../../redux/carriedItem';
import { createClickSuppressor } from './rightpane/rowDrag/clickSuppressor';
import type { AppDispatch, RootState } from '../../redux/store';
import { showSession } from '../../redux/showSession';
import {
  carryEndedAs,
  carryReceiverAt,
  currentCarry,
  endCarry,
  moveCarry,
  putsViewBack,
  subscribeCarry,
  subscribeCarryReroute,
  useCarry,
  useCarryOpens,
  useLiveCarrySaves,
  type CarryReceiver,
} from '../../redux/carry';
import { useDragCard } from '../../redux/dragCard';
import { CARD_OFFSET_Y, cardLeft } from './cardPlace';
import { DragCardBody, dragCardCss } from './dragCardView';

// Above the toast (1050): the card is under the pointer, and a toast arriving
// mid-carry must not cover what is being carried.
const CARD_Z_INDEX = 1100;
// D1 A's +, drawn by the icon font. Typed, so a name the font subset drops fails tsc (KAN-816).
const COPY_BADGE_GLYPH: LigatureIconName = 'add';

export function CarryLayer() {
  const carry = useCarry();
  const opens = useCarryOpens();
  const saves = useLiveCarrySaves();
  const dragCard = useDragCard();
  const COLORS = useThemeColors();
  const tabGroups = useSelector(
    (state: RootState) => state.tabContainerDataState.tabGroups
  );

  // The receiver that owns the pointer, if any (Ruling 2).
  const owning = useRef<CarryReceiver | null>(null);

  // The click Chrome synthesizes after a release, aimed at whatever is under
  // the pointer -- a session row, Open now, the header. Swallowed by the
  // engine's own rule (clickSuppressor.ts): ONE click, the one that follows
  // this press's release, disarmed by the next press.
  const [clicks] = useState(createClickSuppressor);

  // Bound for the life of the layer, not the carry: after Esc the carry is
  // over but its press is not, and the click that follows that press's
  // release still has to be eaten.
  useEffect(() => {
    const onUp = () => clicks.onPointerUp();
    const onClickCapture = (e: MouseEvent) => clicks.onClickCapture(e);
    const onPointerDownCapture = () => clicks.onPointerDownCapture();
    window.addEventListener('pointerup', onUp);
    window.addEventListener('click', onClickCapture, true);
    window.addEventListener('pointerdown', onPointerDownCapture, true);
    return () => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('click', onClickCapture, true);
      window.removeEventListener('pointerdown', onPointerDownCapture, true);
    };
  }, [clicks]);

  const carrying = carry !== null;
  const owner = carry?.owner;

  useEffect(() => {
    if (!carrying) return;

    const release = () => {
      const r = owning.current;
      owning.current = null;
      r?.leave();
    };
    // The first receiver hit owns the pointer; one it stops being hears
    // leave, before the new one hears anything.
    const route = (x: number, y: number) => {
      const hit = carryReceiverAt(x, y);
      if (hit !== owning.current) {
        release();
        owning.current = hit;
      }
      hit?.hover(x, y);
    };

    // The card follows the pointer whoever owns the carry. Everything else is
    // the layer's only while it owns it: an area that adopted the carry
    // (Task 5) routes, releases and cancels its own drag.
    const onMove = (e: PointerEvent) => {
      moveCarry(e.clientX, e.clientY);
      if (currentCarry()?.owner === 'layer') route(e.clientX, e.clientY);
    };
    const onUp = (e: PointerEvent) => {
      if (currentCarry()?.owner !== 'layer') return;
      clicks.armForRelease();
      route(e.clientX, e.clientY);
      const taker = owning.current;
      let taken = false;
      try {
        taken = taker?.take() ?? false;
      } finally {
        // Taken or not, the release ends the gesture: a receiver that
        // committed has done so, and one that refused, or none hit, is a
        // cancel. In a `finally` so a throwing receiver cannot leave the hold
        // on for the rest of the page.
        release();
        endCarry(taken ? 'committed' : 'cancelled');
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || currentCarry()?.owner !== 'layer') return;
      // Consumed here, so Chrome must not also close the popup.
      e.preventDefault();
      // The press is still down: its click follows a release still to come.
      clicks.armUntilRelease();
      release();
      endCarry('cancelled');
    };
    // Chrome dispatches no click after a pointercancel; armed anyway, as the
    // engine does, and the next press disarms it.
    const onCancel = () => {
      if (currentCarry()?.owner !== 'layer') return;
      clicks.armForRelease();
      release();
      endCarry('cancelled');
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    // The move that gave the layer the carry -- a hand-off, or a hand-back
    // -- was dispatched before these listeners existed: routed now, at the
    // point the carry was given at, so the row under it is the target, and
    // its dwell starts, with that move rather than the next one.
    const now = currentCarry();
    if (now?.owner === 'layer') route(now.x, now.y);
    // KAN-820. A reroute is a move that did not happen: the pointer rests where it was.
    const offReroute = subscribeCarryReroute(() => {
      const at = currentCarry();
      if (at?.owner === 'layer') route(at.x, at.y);
    });
    return () => {
      offReroute();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      // However the layer stopped driving -- the carry ended some other way,
      // or an area adopted it -- no receiver owns the pointer any more.
      release();
    };
  }, [carrying, owner, clicks]);

  // KAN-406. A cancelled or copied carry shows its source session again,
  // undoing any spring-open. In the notify, before the frame its scroll is
  // put back on.
  const dispatch: AppDispatch = useDispatch();
  useEffect(() => {
    let last = currentCarry()?.item ?? null;
    return subscribeCarry(() => {
      const now = currentCarry()?.item ?? null;
      if (now === last) return;
      const ended = last;
      last = now;
      if (ended !== null && putsViewBack(carryEndedAs(ended))) {
        // P3. A live carry came from no saved session, so nothing is re-selected.
        const back = sourceSessionIdOf(ended);
        if (back !== null) dispatch(showSession(back));
      }
    });
  }, [dispatch]);

  // A change on THIS page that takes the carried item away -- ⌘Z, a delete --
  // ends the carry: there is nothing left to move. Other pages' changes wait
  // for the release, held by the drag hold the carry keeps on. The press is
  // still down, so its click is eaten when it is released, as after Esc.
  const carried = carry?.item ?? null;
  useEffect(() => {
    if (carried !== null && !isItemStillThere(tabGroups, carried)) {
      clicks.armUntilRelease();
      endCarry('cancelled');
    }
  }, [tabGroups, carried, clicks]);

  // A search started mid-carry cancels it: nothing is carried into the saved side then, a live carry included (KAN-610).
  const { isSearching } = useSavedSearch();
  useEffect(() => {
    if (carried !== null && isSearching) {
      clicks.armUntilRelease();
      endCarry('cancelled');
    }
  }, [isSearching, carried, clicks]);

  // A carry's card wins: at a hand-off the carry starts before the drag card
  // is hidden, so one element is on screen throughout and React keeps it.
  const shown = carry ?? dragCard;
  if (shown === null) return null;

  return createPortal(
    <div
      // `data-carry-card` means "a carry is on"; an in-list drag's card wears
      // `data-drag-card` instead.
      data-carry-card={carry === null ? undefined : ''}
      data-drag-card={carry === null ? '' : undefined}
      aria-hidden="true"
      css={css`
        ${dragCardCss(COLORS)}
        z-index: ${CARD_Z_INDEX};
        /* Over Open now a release copies nothing (N4 A): its contents fade (Justine's pick A). The card stays
           opaque: see-through, the rows behind it showed through like a glitch.
           KAN-815 D3: so does a saved carry's once crossed into Currently open, outside it. */
        html[data-carry-over-open-now] & > :not([data-carry-card-badge]),
        html[data-carry-crossed-out] & > :not([data-carry-card-badge]) {
          opacity: 0.45;
        }
      `}
      style={{
        transform: `translate(${cardLeft(shown.x, window.innerWidth)}px, ${
          shown.y + CARD_OFFSET_Y
        }px)`,
      }}
    >
      <DragCardBody card={shown.card} />
      {carry !== null && (carry.item.source === 'live' ? saves : opens) && (
        // D1 A. The + that says a copy is being made, only where a release makes it: a saved
        // carry's where it opens in Chrome (KAN-815), a live one's where it is saved (KAN-1005).
        <span
          data-carry-card-badge=""
          className="material-symbols-outlined"
          css={css`
            position: absolute;
            top: -7px;
            right: -7px;
            width: 20px;
            height: 20px;
            border-radius: ${RADIUS.CIRCLE};
            display: grid;
            place-items: center;
            font-size: ${ICON.MARK};
            background-color: ${COLORS.LABEL_L1_COLOR};
            color: ${COLORS.PRIMARY_LIGHT};
            html[data-carry-over-open-now] & {
              display: none;
            }
          `}
        >
          {COPY_BADGE_GLYPH}
        </span>
      )}
    </div>,
    document.body
  );
}
