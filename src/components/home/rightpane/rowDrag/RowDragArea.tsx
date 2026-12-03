// Drag to reorder a list of rows, driven directly by pointer events. Two lists
// use it: tabs within a saved window (KAN-128) and windows within a saved
// session (KAN-129).
//
// Chosen over @dnd-kit after building both and measuring: dnd-kit cost 14.91 kB
// gzip against 1.47 kB here (a 10x difference, ~9% of the whole gzipped bundle),
// its default `attributes` nested a button around every row and announced a
// keyboard drag this feature does not ship, and owning the motion outright
// keeps the reorder animation in the same system as the micro-animations
// planned for these rows rather than composing around a library's.
//
// The keyboard is deliberately not a path here: the rows already bind Enter and
// Space to "open this", so a keyboard pick-up would need its own affordance.
// Opening, deleting and renaming all remain keyboard-operable.
//
// This file knows nothing about tabs, windows or Chrome groups. What a drop
// MEANS beyond its index arrives as `resolveDrop`; which part of a row may
// start a drag arrives as `handleSelector`. Both live in dropRules.ts.
//
// TWO ELEMENTS, TWO JOBS. This node owns transform, transition, the lift shadow
// and z-index; the row inside it keeps background-color for selection and the
// inset shadow for hover, and its own transform stays free. Never move a row
// state onto this node's transform, or the reorder motion and that state will
// fight over one channel.
import { css } from '@emotion/react';
import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  DragContext,
  type Ctx,
  type DragState,
  type DragScopes,
} from './dragContext';
import {
  ACTIVATION_DISTANCE_PX,
  bottomOfBandEndingBlock,
  hasNewWindowRoom,
  isInEditableField,
  isInsideList,
  isOnBlock,
  isRowContainer,
  isTrailingBlock,
  isBandFolded,
  isWindowCollapsed,
  markRowContainer,
  newWindowFree,
  publishNewWindowFree,
  setDragging,
  setDragNewSession,
  setDragNewWindow,
  releaseKeptRoom,
  windowBlockAt,
  windowBlocksIn,
  windowOf,
  type ClosedUp,
  type DragKind,
  type DraggableRowProps,
  type DropTarget,
  type FixedRowLanding,
  type GrownWindow,
  type RowDragAreaProps,
} from './dropRules';
import {
  closingShifts,
  freedByRemoving,
  gapChangeShifts,
  landingDeltaAcross,
  landingDeltaOf,
  previewShifts,
  previewShiftsAcross,
  removalShifts,
  reopeningShifts,
  slotLandingBeside,
  windowShiftsAcross,
  type LandingSide,
} from '../../../../utils/functions/dragPreview';
import {
  afterUnfold,
  drawnList,
  landingBoxes,
  type Edges,
  type Rect,
  type Slot,
  type UnfoldedRow,
} from './unfold';
import { CORNER_SHAPE, DURATION, RADIUS } from '../../../../styles/scale';
import { settleSlides } from './settleSlides';
import {
  followIntoView,
  landingTops,
  slideLanding,
  type LandingTops,
} from './landingSlides';
import { CARD_OFFSET_Y } from '../../cardPlace';
import {
  beginDragHold,
  endDragHold,
  isDragHeld,
} from '../../../../redux/dragHold';
import {
  carryEndedAs,
  carryReceiverAt,
  copyKeyHeld,
  currentCarry,
  endCarry,
  measureCarryReceivers,
  moveCarry,
  setCarryOwner,
  startCarry,
  subscribeCarry,
  type CarryCard,
  type CarryReceiver,
} from '../../../../redux/carry';
import { pickOf } from '../../../../redux/carriedItem';
import { useMacKeys } from '../../../../hooks/useIsMac';
import {
  hideDragCard,
  moveDragCard,
  showDragCard,
} from '../../../../redux/dragCard';
import {
  foldBackSpringOpened,
  isSpringOpen,
  springOpenWindow,
  useSpringOpenWindows,
} from '../../../../redux/springOpenWindows';
import { SPRING_SWEEP } from '../../../common/springOpen';
import { createClickSuppressor } from './clickSuppressor';
import { edgeScrollStep } from './edgeScroll';
import {
  NEW_FIRST_WINDOW,
  NEW_LAST_WINDOW,
  measureNewFirstWindowTarget,
  newWindowPlacement,
} from '../newWindowTarget';

// KAN-822. What targetOf answers where nothing is asked: no band, no folded band below.
const NO_TARGET: DropTarget = { bandId: undefined };

// How strongly the landing slot draws when it is clear of the held row.
//
// 1, not 0.3 (KAN-234). The 0.3 was doing two jobs: keeping the slot quieter
// than the held row, and -- unintentionally -- hiding that the line was black
// in every theme. The colour now comes from the theme (see the slot below),
// chosen quiet enough to stand at full strength: LABEL_L2 clears 3:1 against
// every page and no louder. The fade by distance below is what keeps the slot
// from reading as an outline around the held row, and it is unchanged.
const SLOT_OPACITY = 1;

// The landing slot's corners, and the resting slot's that stands in for it
// before a carried window is adopted (KAN-350 V3 A), and the source room's:
// ONE value, so the slot that takes over on entry cannot change shape. A
// row's corners (KAN-721): the slot is the room a row lands in.
const SLOT_RADIUS = RADIUS.CONTROL;

// How strongly the outline over the room a cross-window drag leaves draws
// (KAN-354 C3 A): the mock's value, below the landing slot's. Its contrast
// in every theme is measured in the browser, not assumed from this number.
const SOURCE_ROOM_OPACITY = 0.45;

// The nearest ancestor that actually scrolls.
//
// Resolved from the ROW rather than from the drag area, because the area is
// often not the scroller -- the session list scrolls at a container two levels
// above the rows, and the right pane scrolls above both drag areas it holds.
// Walking up from the row finds whichever one it happens to be.
function scrollableAncestor(from: HTMLElement | null): HTMLElement | null {
  let el: HTMLElement | null = from?.parentElement ?? null;
  while (el && el !== document.body) {
    const overflowY = getComputedStyle(el).overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      el.scrollHeight > el.clientHeight
    ) {
      return el;
    }
    el = el.parentElement;
  }
  return null;
}

// The box the list lives in: the nearest ancestor that scrolls OR COULD.
//
// Not scrollableAncestor, which skips a container whose content happens to fit
// -- the right thing for auto-scroll, where there is nothing to scroll, and the
// wrong thing here. A two-window session never overflows its pane, and the dead
// space under its folded rows is still that pane; measured in the popup, the
// scrolling-ancestor version refused exactly that release (KAN-155).
function paneOf(from: HTMLElement | null): HTMLElement | null {
  let el: HTMLElement | null = from?.parentElement ?? null;
  while (el && el !== document.body) {
    const overflowY = getComputedStyle(el).overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') return el;
    el = el.parentElement;
  }
  return null;
}

// The group band a row sits in, if any (KAN-364).
function bandOf(el: Element | null | undefined): string | undefined {
  return el?.closest<HTMLElement>('[data-band-id]')?.dataset.bandId;
}

// A pane whose content fits, and that content's height (KAN-379). Read from
// its children: a pane that fits reports its own height as scrollHeight.
interface Fitting {
  pane: HTMLElement;
  contentHeight: number;
}

function fittingOf(pane: HTMLElement | null): Fitting | null {
  if (pane === null) return null;
  const top = pane.getBoundingClientRect().top + pane.clientTop;
  let bottom = top;
  for (const child of pane.children) {
    const margin = parseFloat(getComputedStyle(child).marginBottom) || 0;
    bottom = Math.max(bottom, child.getBoundingClientRect().bottom + margin);
  }
  const padding = parseFloat(getComputedStyle(pane).paddingBottom) || 0;
  return { pane, contentHeight: bottom - top + padding + pane.scrollTop };
}

// A landing slot as wide as the held row.
const NO_INSET: DragState['landingInset'] = { left: 0, right: 0 };

// KAN-835. The kinds whose drag folds rows (App.css). A drop that lands later
// keeps the fold until it does: its preview was measured folded.
const FOLDING_KINDS: ReadonlySet<DragKind> = new Set(['window', 'group']);

// KAN-835. How long a committed drop waits for its list to draw the move
// before the rows ease back; a Chrome move lands within ~15ms.
const SETTLE_TIMEOUT_MS = 1000;

// A committed drop, held until its list draws it (KAN-835): the rows and the
// order they were released in, whether the list draws the move in a later
// task, and the fold it keeps meanwhile.
interface Settle {
  rowIds: readonly string[];
  rows: ReadonlyMap<string, HTMLElement>;
  // KAN-850. An adopted drop's phantom, which leaves when the carry ends:
  // that alone draws nothing.
  phantomId: string | null;
  drawsLater: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  // The held row, marked while its fold is kept (App.css folds a held group).
  keptFold: HTMLElement | null;
  // KAN-836. Where the drop showed the window blocks and the dropped row, for
  // a drag that folds nothing; null for one that does.
  landing: { tops: LandingTops; rowId: string } | null;
}

// A kept fold comes off with the hold, unless a drag since has taken it on.
const endFold = (s: Settle) => {
  if (s.keptFold === null) return;
  s.keptFold.removeAttribute('data-drag-held');
  if (!isDragHeld()) setDragging(false);
};

// The preview a committed drop holds: every row where the drop puts it, the
// held one where it was let go. Not at its slot: a source window's room closes
// when the move is drawn, which can put the row's place above the slot.
// KAN-822. `toCard`: how far the held row moves to stand where its card was drawn, the card the user let go.
const settled = (shown: DragState, toCard: number): DragState => ({
  ...shown,
  offset: shown.offset + toCard,
  heldShownAsCard: false,
  sourceRoomDelta: null,
  landingSlotShown: false,
  newlyMeasured: new Set(),
  settling: true,
});

// Whether the list drew something new since the release: its order, or a row
// drawn by another element (moved to another window or band).
const redrawn = (
  s: Settle,
  rowIds: readonly string[],
  rows: ReadonlyMap<string, HTMLElement>
) => {
  const kept = (id: string) => id !== s.phantomId;
  const before = s.rowIds.filter(kept);
  const now = rowIds.filter(kept);
  return (
    before.length !== now.length ||
    before.some((id, i) => now[i] !== id) ||
    [...s.rows].some(([id, el]) => kept(id) && rows.get(id) !== el)
  );
};

// Where a release lands: in which window, and at which index AMONG THAT
// WINDOW'S ROWS with the held one lifted out -- the index the list applies to
// that window's stored tabs (KAN-132). In a list with no windows the window is
// undefined and the index counts every row, exactly as it did before a list
// could span windows.
interface Landing {
  windowId: string | undefined;
  index: number;
  // The list's landingRange moved the index off the one the pointer names
  // (KAN-280). Such a landing is not where the pointer is, so nothing under
  // the pointer is its target -- see targetOf.
  clamped: boolean;
}

// How much room a row takes up: its border box plus the margin that separates
// it from the row beside it. Lifting it out of the flow closes exactly this
// much, wherever it sits, which is what the preview shifts every passed row by.
//
// Not the same number as its height, and the difference is why KAN-163 existed.
// Every row is a wrapper this file owns, holding a block the list owns, and
// that block's margin COLLAPSES THROUGH the wrapper -- the wrapper sets no
// bottom border, padding or height to stop it. So the margin spaces the rows on
// screen while sitting outside the wrapper's border box, which is the only
// thing getBoundingClientRect reports. Measured: a folded window row is 32px
// tall and 40px apart from the next one.
//
// MEASURED AMONG ITS SIBLINGS, not against the next row in the list, and that
// distinction is load-bearing. The `tabs` scope is a FLAT list of every tab in
// the window, so two consecutive ROWS need not be consecutive in the LAYOUT:
// between the last tab before a group and that group's first member sits the
// group's band header. Reading the next row's top there swallows 32px of chrome
// belonging to neither row, and the held tab reports a 66px footprint instead
// of its own 34 -- measured, and four times worse than the bug this fixes.
//
// Siblings cannot lie that way: whatever sits between two of them is margin.
//
// Read from the layout rather than the stylesheet, because the value is
// per-list and not reliably predictable from the CSS: windows sit 8px apart,
// items 2px, and tabs within a group 0px.
function footprintOf(
  el: HTMLElement | null,
  container: HTMLElement | null,
  height: number
): number {
  if (!el) return height;

  // A wrapper that exists only to hold this row IS the row as far as the list
  // is concerned -- a loose tab is a `tabs` row inside an `items` row, and the
  // margin that spaces it lives on the outer one. Never climb past the drag
  // area itself, which would start measuring the list against its neighbours.
  //
  // Nor ONTO any box that holds a list's rows (KAN-132): another area's
  // container, or a box a list marked with `markRowContainer`. Both lists here
  // now span every window, so neither one's container sits anywhere near its
  // rows -- and in a window holding a single item, everything between that item
  // and the window's own block has exactly one child, which is the shape this
  // climb is looking for. Stopping below such a box leaves the measurement on
  // the same element it was on while every window had lists of its own.
  let box: HTMLElement = el;
  while (
    box !== container &&
    box.parentElement &&
    box.parentElement !== container &&
    !isRowContainer(box.parentElement) &&
    box.parentElement.children.length === 1
  ) {
    box = box.parentElement;
  }

  const self = box.getBoundingClientRect();

  // ITS OWN MARGINS, not the gap to whatever sits beside it (KAN-167).
  //
  // This used to measure the distance to the next sibling, and with collapsing
  // margins that attributes the NEIGHBOUR's margin to this row. Measured in the
  // popup: loose tabs sit flush, 0px apart, but a group's band carries
  // `margin: 2px 0`, so the tab above one reported 34 for a row occupying 32 --
  // and every element the preview displaced then moved 2px too far.
  //
  // Read from the element the margin is actually ON. Every row here is a
  // wrapper this file owns holding a block the list owns, and that block's
  // margin COLLAPSES THROUGH the wrapper -- the wrapper sets no border, padding
  // or height to stop it. So the margin spaces the rows on screen while
  // reporting 0 on the box `getBoundingClientRect` measures, which is exactly
  // why the sibling distance was used in the first place.
  //
  // Windows are unaffected: a window row is 32 tall and carries its own
  // `margin-bottom: 8px`, so it comes out at 40 either way. The two
  // measurements diverge only where a NEIGHBOUR contributes margin, and the
  // band is the only neighbour in this app that does.
  // THE BOTTOM MARGIN ONLY. A footprint is a top-to-next-top pitch, so the gap
  // it includes is the one BELOW the row -- and adjacent margins collapse, so
  // adding the top one as well double-counts a gap this row shares with its
  // neighbour. Measured: two group bands 2px apart each carry `margin: 2px 0`,
  // and summing both put every item 2px out.
  const inner = box.firstElementChild ?? box;
  const own =
    self.height + (parseFloat(getComputedStyle(inner).marginBottom) || 0);

  // A row with no height at all has not been laid out yet; fall back rather
  // than hand the preview a zero it would shift everything by.
  return own > 0 ? own : height;
}

// Two sets of shifts on one list, added key by key (KAN-169). A slot the held
// row passes AND a removed band closes up past moves by both; a slot in one set
// only keeps that one; absent stays absent, as every shifts object promises.
function summed(
  a: Readonly<Record<string, number>>,
  b: Readonly<Record<string, number>>
): Record<string, number> {
  const out: Record<string, number> = { ...a };
  for (const [key, shift] of Object.entries(b)) {
    out[key] = (out[key] ?? 0) + shift;
  }
  return out;
}

// A band a release removes, as the hit test needs it (KAN-916): rows and
// bands after slot `lastSlot` in `windowId` are drawn `by` px higher.
interface ClosedSpan extends ClosedUp {
  windowId: string | undefined;
  lastSlot: number;
}

// KAN-822 (pick 2B). A lone tab's emptied band, its room held open, and the band right below it.
interface HeldOpenRoom {
  bandId: string;
  belowBandId: string;
}

// Where a release lands and what on, as `decide` answers it (KAN-916).
interface Decided {
  landing: Landing | undefined;
  target: string | undefined;
  foldedBandBelowId: string | undefined;
  roomHeldOpen: HeldOpenRoom | undefined;
}

// Everything a live drag needs. One record per drag, made at the press or at
// an adoption (KAN-350), and dropped when the drag ends: nothing in it
// outlives the drag it describes.
interface LiveDrag {
  rowId: string;
  startX: number;
  startY: number;
  started: boolean;
  rects: Rect[];
  fromIndex: number;
  // The held row's border box, which is what the containment guard's slack is
  // measured in, and its footprint, which is what the preview shifts by. Two
  // names because they are two different quantities (KAN-163).
  height: number;
  footprint: number;
  lastX: number;
  lastY: number;
  // How far left of the held row's box its press was: its drag dots
  // (KAN-703), else 0. Added back before asking which band the pointer is in,
  // so a grouped tab picked up by its dots reads as in its band, as a press
  // on the row does (KAN-704).
  pressOffRowX: number;
  // Auto-scroll (KAN-152). The scrolling ancestor, and where it stood when
  // the rects were measured -- every index comparison is done in the list's
  // own content space so that scrolling cannot invalidate it.
  scroller: HTMLElement | null;
  startScrollTop: number;
  // The scroll at pointer-down, before any collapse -- what a drag that
  // commits nothing puts back (KAN-157). Not startScrollTop, which is
  // deliberately re-read AFTER the collapse (KAN-154) and so describes the
  // folded list, not the one the user was looking at.
  scrollTopAtPress: number;
  maxScroll: number;
  // A list with no scroller when measured: an open can make it scroll (KAN-379).
  fittedAtStart: Fitting | null;
  // Where a release still counts as a drop on this list, when the list has
  // opted in (KAN-155). Null otherwise, and then only the rows count.
  pane: HTMLElement | null;
  // The held row's element while a started drag holds it (KAN-160). Kept
  // here so finish clears the element the marker was set on.
  heldEl: HTMLElement | null;
  // The saved-window block the held row sits in, read at drag start
  // (KAN-132): where a release outside every window can still land, and
  // whether this list's rows sit in windows at all. Null for a row in no
  // window.
  heldWindow: HTMLElement | null;
  // The carry receiver -- the session list -- at a point, for a drag that
  // hands off to the carry when the pointer reaches one (KAN-350, KAN-352).
  // Set at activation, with every receiver's box read there, once, so a move
  // costs no layout read (measureCarryReceivers): for a list with carryOut,
  // and for an adopted drag, which hands its carry back. Null for every other
  // list, which never asks a receiver anything.
  receiverAt: ((x: number, y: number) => CarryReceiver | null) | null;
  // A hit test: is this point on the session header's New window target
  // (KAN-361 N1 B)? Built from the target's box, read once at activation
  // like the receivers': for a list that offers a new window, while the
  // target is drawn. Null for every other list, which never lands there. A
  // point on it lands as a new first window (landingOf), and is never a
  // hand-off (onMoveEvent, Q3 i).
  isOnNewFirstWindow: ((x: number, y: number) => boolean) | null;
  // The window a point on it lands as: NEW_FIRST_WINDOW, or an adopted
  // drag's header landing (adoptedHeaderLanding, KAN-815), or a list's own
  // (liveNewWindowLandings, KAN-949).
  newFirstWindowId: string;
  // KAN-949. onHeldChange was told this drag's row, so its end tells it the drag is over.
  toldHeld: boolean;
  // KAN-949. The windows this list's own New window boxes land as (liveNewWindowLandings), for a held row it
  // offers them to: a landing on one leaves the room where the row was, so nothing moves while the user aims
  // (spec 11). Empty for every other drag.
  ownNewWindowIds: readonly string[];
  // KAN-280 Part F (P1). Whether a point is left or right of handsOffOutside's box, read at activation; null without it.
  besidePane: ((x: number) => boolean) | null;
  // KAN-944. The list fit at pick-up and scrolls only for the room this drag
  // gave it, so its bar stays off like a list that fits.
  fitsWithoutRoom: boolean;
  // The last target resolveDrop named, so the list hears only about changes
  // rather than once per pointer move (KAN-164).
  dropTarget: string | undefined;
  // The list AS DRAWN -- every row plus every fixed row the list declared,
  // in layout order (KAN-166). The preview runs here rather than over `rects`
  // because a drop can move a row past a title row without changing its row
  // index, and in a list of rows alone that has no expression.
  //
  // A second array rather than a wider `rects`, so the DROP path -- which is
  // correct, and speaks row indices the reducers share -- is untouched.
  slots: Slot[];
  // Row index -> slot index, and fixed-row key -> slot index. Both are the
  // same translation and neither is derivable from the other once a fixed row
  // sits between two rows.
  slotOfRow: number[];
  slotOfFixed: Map<string, number>;
  // The fixed rows in `slots`, kept apart so an open can rebuild it (KAN-379).
  fixed: Slot[];
  // Where each saved window this list spans ENDS, in content space, measured
  // with the rows (KAN-132). A row landing past another window's last row --
  // or in a collapsed one, which draws no rows -- is placed there.
  windowBottoms: Map<string, number>;
  // Where each starts: what a window opened mid-drag is read against (KAN-379).
  windowTops: Map<string, number>;
  // Windows drawn folded when measured, until an open re-measures them.
  foldedWindows: Set<string>;
  // Keys an open measured since the last published preview (KAN-379).
  newlyMeasured: Set<string>;
  // The saved windows this list spans, in render order (KAN-184). What the
  // preview needs to know to move the ones BETWEEN the source and the
  // destination, so the destination can make room. Never the trailing
  // block (KAN-366), which no preview moves.
  windowOrder: string[];
  // Where each window's list CONTENT starts, in content space (KAN-169): what
  // stands in for the slot above a span that leads its window. Keyed like
  // the slots, so a list with no windows has one entry under undefined.
  listTops: Map<string | undefined, number>;
  // An ADOPTED drag (KAN-350): started by the pointer coming into the pane
  // while a carry was on, rather than by a press here. The carry, not this
  // area, owns the drag hold and the published kind, and ends them: see
  // endCarry.
  adopted: boolean;
  // The window the last preview landed in, so the list hears only about
  // changes (onLandingWindowChange).
  landingWindow: string | undefined;
  // KAN-822. The last preview joined a folded band: a committed move with no landing slot or row to glide to.
  joinsFoldedBand: boolean;
  // KAN-822 (KAN-959). The last preview held a lone tab's emptied room open: the drop closes it, and what is below glides up.
  roomHeldOpen: boolean;
  // The card this drag shows at the pointer while it is still a drag in its
  // own list (KAN-354), or null for a drag that shows none: its list has no
  // carryOut, the carryOut has no card for this row, or the drag is adopted
  // (the carry's card is already up). Set at activation, from the same
  // carryOut a hand-off calls. The hand-off calls it again and starts the
  // carry with THAT card, not this one: the same row, so the same card,
  // drawn in the same element (CarryLayer draws `carry ?? dragCard`).
  card: CarryCard | null;
  // Whether `card` has been put up (KAN-359). Not at activation: in the
  // commit that hides the held row -- see the layout effect that shows it.
  // Once per drag; the card is only moved from then on.
  cardShown: boolean;
  // The boxes a release can land as (KAN-364), from `rects`: each group
  // band's member row by band id, and a loose row's. Null where the list
  // drew none.
  memberEdges: Map<string, Edges>;
  looseEdges: Edges | null;
  // The collapsed window block this drag rests on (KAN-379), or null.
  dwell: HTMLElement | null;
  // The preview last drawn, which a committed drop holds (KAN-835).
  shown: DragState | null;
}

// Ends a dwell; removing the attribute cancels its sweep (KAN-379).
function endDwell(l: LiveDrag): void {
  l.dwell?.removeAttribute('data-spring-dwell');
  l.dwell = null;
}

// A drag as the press (or an adoption) starts it: not yet measured, which is
// activation's work. The pane a release may clamp to, the scroller and its
// limit are read here, before the held row carries any transform -- see
// `begin` on why.
function pressRecord(
  rowId: string,
  fromIndex: number,
  x: number,
  y: number,
  el: HTMLElement | null,
  clampDropToEnds: boolean,
  adopted: boolean
): LiveDrag {
  const scroller = scrollableAncestor(el);
  return {
    rowId,
    // Read at activation: from the press, or for an adoption from its carry.
    pressOffRowX: 0,
    startX: x,
    startY: y,
    started: false,
    rects: [],
    fromIndex,
    height: 0,
    footprint: 0,
    lastX: x,
    lastY: y,
    scroller,
    startScrollTop: scroller?.scrollTop ?? 0,
    scrollTopAtPress: scroller?.scrollTop ?? 0,
    maxScroll: scroller
      ? Math.max(0, scroller.scrollHeight - scroller.clientHeight)
      : 0,
    fittedAtStart: null,
    pane: clampDropToEnds ? paneOf(el) : null,
    heldEl: null,
    heldWindow: null,
    receiverAt: null,
    isOnNewFirstWindow: null,
    newFirstWindowId: NEW_FIRST_WINDOW,
    toldHeld: false,
    ownNewWindowIds: [],
    besidePane: null,
    fitsWithoutRoom: false,
    dropTarget: undefined,
    slots: [],
    slotOfRow: [],
    slotOfFixed: new Map(),
    fixed: [],
    windowOrder: [],
    windowBottoms: new Map(),
    windowTops: new Map(),
    foldedWindows: new Set(),
    newlyMeasured: new Set(),
    listTops: new Map(),
    adopted,
    landingWindow: undefined,
    joinsFoldedBand: false,
    roomHeldOpen: false,
    card: null,
    cardShown: false,
    memberEdges: new Map(),
    looseEdges: null,
    dwell: null,
    shown: null,
  };
}

export const RowDragArea: React.FC<RowDragAreaProps> = ({
  rowIds,
  scope,
  onMove,
  handleSelector,
  dragKind = 'tab',
  dropsAcrossWindows = false,
  clampDropToEnds = false,
  restoreScrollIfNoDrop = false,
  landingRange,
  acceptsWindow,
  resolveDrop,
  onDropTargetChange,
  fixedRowSelector,
  landsBesideFixedRow,
  fixedRowsRemovedBy,
  gapChangesBy,
  carryOut,
  adoptRowId,
  adoptedRowLandsAs,
  onLandingWindowChange,
  offersNewWindow = false,
  adoptedHeaderLanding,
  liveNewWindowLandings,
  onHeldChange,
  keepWindowOpen,
  disabled = false,
  handsOffOutside,
  carryOnly = false,
  children,
}) => {
  const parent = useContext(DragContext);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const [drag, setDrag] = useState<DragState | null>(null);

  // Everything the live drag needs, kept in a ref so the window listeners are
  // installed once rather than re-bound on every pointermove.
  const live = useRef<LiveDrag | null>(null);

  // The auto-scroll frame, cancelled on drop. A ref rather than state: it is
  // never rendered, and re-rendering every frame is the thing this is trying to
  // avoid making worse.
  const scrollFrame = useRef(0);

  // The click Chrome synthesizes for a drag's own release, aimed at the held
  // row because it tracks the pointer -- see clickSuppressor.ts for the rule,
  // which the carry shares (KAN-350). One per area, for the area's life.
  const [clicks] = useState(createClickSuppressor);

  // Who this area is to dragCard.ts (KAN-354): only the area that showed the
  // card can move or hide it, so another area ending a drag of its own --
  // or unmounting -- cannot take this one's card down.
  const [cardOwner] = useState(() => Symbol('drag card'));

  // KAN-379. The listener effect's re-measure, for the layout effect below.
  const remeasure = useRef<((opened: ReadonlySet<string>) => void) | null>(
    null
  );
  const springOpened = useSpringOpenWindows();

  // KAN-835. The committed drop the rows hold for, and whether the commit that
  // ends it drew the move (its rows then jump to their new places).
  const settle = useRef<Settle | null>(null);
  const landed = useRef(false);
  // KAN-836. What the commit that draws the move glides from.
  const landedFrom = useRef<Settle['landing']>(null);
  const endSettle = useCallback((drawn: boolean) => {
    const s = settle.current;
    if (s === null) return;
    if (s.timer !== null) clearTimeout(s.timer);
    settle.current = null;
    endFold(s);
    landed.current = drawn;
    landedFrom.current = drawn ? s.landing : null;
    setDrag(null);
  }, []);

  const register = useCallback((rowId: string, el: HTMLElement | null) => {
    if (el) rows.current.set(rowId, el);
    else rows.current.delete(rowId);
  }, []);

  const begin = useCallback(
    (
      rowId: string,
      clientX: number,
      clientY: number,
      target: EventTarget | null
    ) => {
      if (disabled) return;

      // A second press (a second finger or pen) while a drag is already
      // started must be ignored, not swap in as the new hold record: `finish`
      // reads `live.current` back and returns early for an UNSTARTED record,
      // so the started drag's endDragHold() would never run and the hold
      // would leak for the rest of the page (KAN-279 D12).
      if (live.current?.started) return;

      // Nor while something is carried (KAN-350). The carry holds the drag
      // hold and the drag kind this area would start again, and its finish
      // would end them both with the carry still on. A second pointer is the
      // only way here: the carry's own press is still down.
      if (currentCarry() !== null) return;

      // A press in a text field starts a selection, not a drag (KAN-162). The
      // window rename field sits inside the window's handle, and selecting
      // its text used to fold every window and move the window.
      if (isInEditableField(target)) return;

      // A drop still landing gives its rows back first: a drag measures them at rest.
      endSettle(false);

      // The handle must be inside THIS row, not merely an ancestor of the
      // press. `closest` walks all the way to the document, so without the
      // containment check a handle anywhere above the area would qualify every
      // press in it -- which is the nesting bug this prop exists to prevent,
      // reintroduced one level higher up.
      if (handleSelector) {
        const el = rows.current.get(rowId);
        const handle =
          target instanceof Element ? target.closest(handleSelector) : null;
        if (!handle || !el?.contains(handle)) return;
      }

      // Resolved HERE, at pointer-down, and not at activation -- because by
      // activation the held row already carries a transform, and a transform
      // EXTENDS the scrollable overflow area. Measured in the real popup: while
      // auto-scrolling, scrollHeight climbed 820 -> 1393 in step with scrollTop,
      // so a limit read live was a limit that ran away from the pointer as fast
      // as it approached it. jsdom cannot show this at all -- scrollHeight there
      // is whatever a test stubs -- so it is pinned by a test that makes the
      // stub grow.
      live.current = pressRecord(
        rowId,
        rowIds.indexOf(rowId),
        clientX,
        clientY,
        rows.current.get(rowId) ?? null,
        clampDropToEnds,
        false
      );
    },
    [rowIds, handleSelector, disabled, clampDropToEnds, endSettle]
  );

  useEffect(() => {
    // Everything below works in the list's CONTENT space -- viewport y plus the
    // scroller's current scrollTop. The rects are measured once (see below) and
    // auto-scroll moves the list under them, so a viewport comparison would go
    // stale the instant the list scrolled: rows would appear to drift past the
    // pointer and the drop would land somewhere the user never pointed.
    //
    // With no scrolling ancestor scrollTop is 0 and this is exactly the
    // arithmetic that was here before.
    const contentY = (l: NonNullable<typeof live.current>, clientY: number) =>
      clientY + (l.scroller?.scrollTop ?? 0);

    // The saved-window block a release at the pointer lands by (KAN-132): the
    // block the pointer is over, or null -- and null too where the last
    // window's own overshoot keeps priority over the trailing block (KAN-366
    // B, below).
    //
    // Only for a list whose rows sit IN windows AND whose drops may cross from
    // one to another. The window list's container holds every block too, but its
    // rows wrap blocks rather than sitting in one, and a window drag that asked
    // this would land at index 0 of a block none of its rows were counted in.
    // A list that has not opted in answers every question in the held row's own
    // window, which is what refuses a release over any other one.
    //
    // Read from the live layout, unlike the rows: a tab drag moves rows by
    // transform and never a window's own box, so every block still stands where
    // it stood at drag start, and a viewport hit test needs no scroll term.
    //
    // A forced layout read: windowBlockAt calls getBoundingClientRect on every
    // window block in the pane. Call ONCE per move and thread the answer down
    // -- landingOf and dropRoot both used to call this themselves, and
    // onMoveEvent's drop-target notifier called it a third time through
    // dropRoot, which on a 20-window session was ~60 forced layout reads per
    // pointermove before counting judgeDrop's own call at drop time.
    //
    // NOT CACHED ACROSS MOVES, even keyed on pointer position: auto-scroll
    // moves every block's box without moving the pointer, so a position-keyed
    // cache would answer a stale block on the frame after the list scrolls.
    // Every call site that runs once per move computes this fresh, right at
    // its own top, and passes the one answer down -- see update() and
    // autoScroll() below, and judgeDrop further down, which computes its own
    // for a different reason (see judgeDrop's own comment).
    //
    // "DRAG IT TO THE END" KEEPS PRIORITY over the trailing block (KAN-366
    // B), and this is where, so landingOf, dropRoot and targetOf all read the
    // one answer. A row of the LAST window let go within its overshoot slack
    // -- half the held row below that window's last row, the same test
    // landingOf applies outside every block -- names no block here, exactly
    // as before the trailing block existed, and lands last in its own
    // window. Past the slack it is the trailing block: a new last window. A
    // row of any other window has no slack there: anywhere below the last
    // window is the new window.
    //
    // AND ONLY INSIDE THE PANE. The trailing block's space ends at the
    // pane's bottom: below it -- the pointer captured outside the popup, or
    // over whatever the tab view draws there -- is no place the user can
    // see, and in a list not scrolled to its end the block is not on screen
    // at all, so a release there would make a window that was never lit.
    // Read live, and only when the pointer is in that space: a spring-open's
    // peek can lay the page out again mid-drag.
    // KAN-822. `grown`: hit as drawn while a lone tab's held room makes its window a row taller.
    const landingBlock = (
      l: NonNullable<typeof live.current>,
      grown?: GrownWindow
    ) => {
      if (!l.heldWindow || !dropsAcrossWindows) return null;
      const block = windowBlockAt(
        containerRef.current,
        l.lastX,
        l.lastY,
        grown
      );
      if (block === null || !isTrailingBlock(block)) return block;
      const paneBottom = paneOf(l.heldEl)?.getBoundingClientRect().bottom;
      if (paneBottom === undefined || l.lastY > paneBottom) return null;
      if (overshootsLastWindow(l)) return null;
      return lastWindowTakingHalfRowBelowItsGroup(l) ?? block;
    };

    // KAN-822 (pick 1B). The last window block when the pointer is in the half row below the group that ends it, else null.
    const lastWindowTakingHalfRowBelowItsGroup = (
      l: NonNullable<typeof live.current>
    ): HTMLElement | null => {
      const below = halfRowBelowLastGroup(l, l.height);
      return below !== undefined && contentY(l, l.lastY) <= below.reach
        ? below.block
        : null;
    };

    // KAN-822 (pick 1B). For a tab, the last window and how far down (content space) its ending group's half row reaches.
    const halfRowBelowLastGroup = (
      l: NonNullable<typeof live.current>,
      heldHeight: number
    ): { block: HTMLElement; reach: number } | undefined => {
      if (dragKind !== 'tab' || !l.heldWindow || !dropsAcrossWindows) {
        return undefined;
      }
      const last = lastWindowRows(l);
      if (last === undefined || refuses(l, last.id)) return undefined;
      const scrollTop = l.scroller?.scrollTop ?? 0;
      const bottom = bottomOfBandEndingBlock(
        last.block,
        last.rowsBottom - scrollTop
      );
      return bottom === undefined
        ? undefined
        : {
            block: last.block,
            reach:
              bottom +
              scrollTop -
              closedUpByLandingAtEnd(l, last.id) +
              heldHeight / 2,
          };
    };

    // KAN-822 (pick 1B). The last window and where its rows end (content space): as measured, or off the page before measuring.
    const lastWindowRows = (
      l: NonNullable<typeof live.current>
    ): { id: string; block: HTMLElement; rowsBottom: number } | undefined => {
      const blocks = windowBlocksIn(containerRef.current).filter(
        (b) => !isTrailingBlock(b)
      );
      const measuredId = l.windowOrder[l.windowOrder.length - 1];
      const block =
        measuredId === undefined
          ? blocks[blocks.length - 1]
          : blocks.find((b) => b.dataset.dropWindowId === measuredId);
      const id = block?.dataset.dropWindowId;
      if (block === undefined || id === undefined) return undefined;
      if (measuredId !== undefined) {
        return {
          id,
          block,
          rowsBottom: rowsIn(l, id).reduce(
            (bottom, r) => Math.max(bottom, r.mid + r.height / 2),
            -Infinity
          ),
        };
      }
      const scrollTop = l.scroller?.scrollTop ?? 0;
      return {
        id,
        block,
        rowsBottom: rowIds.reduce((bottom, rowId) => {
          const el = rows.current.get(rowId);
          return el !== undefined && windowOf(el) === block
            ? Math.max(bottom, el.getBoundingClientRect().bottom + scrollTop)
            : bottom;
        }, -Infinity),
      };
    };

    // KAN-822 (pick 1B). How far a release at the last window's end closes that window up (KAN-916), so the half row follows the drawn group.
    const closedUpByLandingAtEnd = (
      l: NonNullable<typeof live.current>,
      lastId: string
    ): number => {
      const atEnd: Landing = {
        windowId: lastId,
        index: rowsIn(l, lastId).filter((r) => r.id !== l.rowId).length,
        clamped: false,
      };
      const span = removedSpanOf(l, atEnd, undefined);
      return span !== undefined &&
        l.slots[span.first]?.windowId === lastId &&
        heldOpenRoomOf(l, span, atEnd) === undefined
        ? span.freed
        : 0;
    };

    // Is the held row's own window the last one -- the one the trailing
    // block follows -- and the pointer within that window's overshoot
    // slack? Read off the window order measured at activation, in document
    // order.
    const overshootsLastWindow = (
      l: NonNullable<typeof live.current>
    ): boolean => {
      const own = l.heldWindow?.dataset.dropWindowId;
      if (
        own === undefined ||
        l.windowOrder[l.windowOrder.length - 1] !== own
      ) {
        return false;
      }
      return isInsideList(
        rowsIn(l, own),
        contentY(l, l.lastY),
        l.height / 2,
        l.slots.find((s) => s.windowId === own)?.top
      );
    };

    // KAN-944. Under half a row free below the last window, a list that fits
    // gets the room a list that scrolls has, so New window is reached at its
    // end. Its bar stays off, as the list only scrolls for this drag.
    const giveRoomIfTight = (l: NonNullable<typeof live.current>) => {
      const free = newWindowFree();
      const heldHeight = l.heldEl?.getBoundingClientRect().height ?? 0;
      if (
        free === null ||
        free -
          takenFromNewWindow(l, heldHeight) -
          heldRoomMovesNewWindowBy(l) >=
          heldHeight / 2
      )
        return;
      const pane = paneOf(l.heldEl);
      setDragNewWindow(true, true);
      publishNewWindowFree(pane, true);
      l.scroller = pane;
      l.fitsWithoutRoom = true;
      const fit = fittingOf(pane);
      if (fit !== null) {
        l.maxScroll = Math.max(0, fit.contentHeight - fit.pane.clientHeight);
      }
      if (!scrollFrame.current) {
        scrollFrame.current = requestAnimationFrame(autoScroll);
      }
    };

    // KAN-822 (Important 1). How far a room held open in the last window moves New window down: a row, or nothing.
    const heldRoomMovesNewWindowBy = (
      l: NonNullable<typeof live.current>
    ): number => {
      const own = l.heldWindow?.dataset.dropWindowId;
      return own !== undefined &&
        own === l.windowOrder[l.windowOrder.length - 1] &&
        holdsRoomAtEnd(l, own)
        ? l.footprint
        : 0;
    };

    // KAN-822 (pick 1B, R3). How much of the New window block the half row below the last window's group takes.
    const takenFromNewWindow = (
      l: NonNullable<typeof live.current>,
      heldHeight: number
    ): number => {
      const below = halfRowBelowLastGroup(l, heldHeight);
      const trailing = windowBlocksIn(containerRef.current).find(
        isTrailingBlock
      );
      if (below === undefined || trailing === undefined) return 0;
      const trailingTop =
        trailing.getBoundingClientRect().top + (l.scroller?.scrollTop ?? 0);
      return Math.max(0, below.reach - trailingTop);
    };

    // Whether a landing in `windowId` makes a new window: the session header's
    // target or the trailing block (KAN-361, KAN-366 B), or an adopted drag's
    // header landing (KAN-815).
    const makesNewWindow = (
      l: NonNullable<typeof live.current>,
      windowId: string | undefined
    ) =>
      newWindowPlacement(windowId) !== undefined ||
      (windowId !== undefined && windowId === l.newFirstWindowId);

    // One window's rows, in list order. Undefined picks out the rows in no
    // window, which in a list with no windows is all of them.
    const rowsIn = (
      l: NonNullable<typeof live.current>,
      windowId: string | undefined
    ) => l.rects.filter((r) => r.windowId === windowId);

    // Does the list refuse this row in this window (KAN-280)? Only a window a
    // list opted to judge can refuse: with no `acceptsWindow`, or no window at
    // all, the answer is always no.
    const refuses = (
      l: NonNullable<typeof live.current>,
      windowId: string | undefined
    ) =>
      windowId !== undefined &&
      acceptsWindow !== undefined &&
      !acceptsWindow(l.rowId, windowId);

    // What resolveDrop is handed: the block the pointer is over (KAN-132). A
    // band belongs to exactly one window, so a wider search could only answer
    // with a band this release does not land in. Outside every block it is the
    // held row's own -- the one window still in play, see landingOf -- and for
    // a list with no windows, the list itself.
    //
    // Takes `block` rather than calling landingBlock itself: every caller
    // in this move's own flow already has one, computed once for that flow --
    // see the perf note on landingBlock above. Passing it in is what
    // keeps this a second READ of that answer, not a second forced layout.
    //
    // A block whose window refuses the row is searched as if the pointer were
    // outside every block (KAN-280): a band there is not a place this release
    // can land, so it must not be marked as one.
    const dropRoot = (
      l: NonNullable<typeof live.current>,
      block: HTMLElement | null
    ) =>
      (block !== null && !refuses(l, block.dataset.dropWindowId)
        ? block
        : null) ??
      l.heldWindow ??
      containerRef.current;

    // The slot a landing IN THE HELD ROW'S OWN WINDOW names, in the list AS
    // DRAWN, which spans the whole pane (KAN-132). The landing index counts one
    // window's rows, so it becomes a row of the full list through that window's
    // rows before it can name a slot. A refused release names the slot the row
    // left.
    //
    // Every index a release in its own window can name HAS a row -- the held
    // row itself is one of them -- so the fallback is unreachable. It answers
    // "nothing moves" rather than a window-local index read as a pane-wide one
    // (KAN-131). A landing in another window is not a slot the row moves to at
    // all; see insertionSlotOf.
    const slotOfLanding = (
      l: NonNullable<typeof live.current>,
      landing: Landing | undefined,
      from: number
    ): number => {
      if (landing === undefined) return from;
      const row = rowsIn(l, landing.windowId)[landing.index];
      return row === undefined ? from : (l.slotOfRow[row.index] ?? row.index);
    };

    // Where a row landing in ANOTHER window is inserted (KAN-132): the slot it
    // goes in front of, in the list as drawn -- or `l.slots.length`, past every
    // slot, when it lands after that window's last row or in a window with no
    // rows drawn at all.
    //
    // A title row the list names wins over the row index, for the same reason
    // as within one window (KAN-166, KAN-174): "before row t" is ambiguous when
    // a title row sits in front of t.
    const insertionSlotOf = (
      l: NonNullable<typeof live.current>,
      landing: Landing,
      beside: { fixedRowId: string; side: LandingSide } | undefined
    ): number => {
      const fixed =
        beside === undefined ? undefined : l.slotOfFixed.get(beside.fixedRowId);
      if (beside !== undefined && fixed !== undefined) {
        return beside.side === 'before' ? fixed : fixed + 1;
      }
      const row = rowsIn(l, landing.windowId)[landing.index];
      return row === undefined
        ? l.slots.length
        : (l.slotOfRow[row.index] ?? l.slots.length);
    };

    // Where a release at the pointer's current position lands, or undefined
    // where it would be refused.
    //
    // THE ONE DECISION, used by both the preview and the release (KAN-158).
    // The preview used to count midpoints on its own, so it always named some
    // index -- and where the release was refused (above, below or beside the
    // pane; a tab outside its window) it opened a gap and promised a move that
    // never came. Two copies of this rule are two chances to disagree.
    //
    // Reads the pane's box, so like everything here it must run while the
    // drag's own layout stands -- see judgeDrop.
    //
    // Takes `block` rather than calling landingBlock itself -- see the
    // perf note there. The caller computed it once, for this same move.
    const landingOf = (
      l: NonNullable<typeof live.current>,
      block: HTMLElement | null,
      closed?: ClosedSpan
    ): Landing | undefined => {
      // On the session header's New window target (KAN-361 N1 B): a new
      // first window, whatever window block, row or pane edge is near. Asked
      // before any of them, because the target is outside the list: no
      // window is under it, and the held row's own window would otherwise
      // answer for it.
      if (l.isOnNewFirstWindow?.(l.lastX, l.lastY) === true) {
        return { windowId: l.newFirstWindowId, index: 0, clamped: false };
      }

      // Off the trailing block, an adopted carry has no window of its own to
      // overshoot (KAN-369): only landingBlock's bounds can make a new window.
      if (block === null && l.heldWindow && isTrailingBlock(l.heldWindow)) {
        return undefined;
      }

      // Content space, matching how the rects were measured. Using the raw
      // viewport y here would misjudge both the containment test and the
      // landing index by however far the list had auto-scrolled.
      const dropY = contentY(l, l.lastY);

      // WHICH WINDOW (KAN-132): the one whose block the pointer is over. Its
      // header counts, and so does a collapsed window, which draws no rows at
      // all -- both land at index 0, because none of their midpoints is passed.
      //
      // Outside every block, only the held row's own window is still in play,
      // and only near its own rows: the guard below. That is the forgiveness
      // "drag it to the end" has always had -- an overshoot past a window's
      // last row lands in the gap under its block, and still means "last".
      // Anything further out names no window, and is refused -- but below
      // the last window, where the trailing block takes it (windowBlockAt),
      // and the last window's own overshoot keeps its slack
      // (landingBlock).
      const windowId = (block ?? l.heldWindow)?.dataset.dropWindowId;
      const rows = rowsIn(l, windowId);

      // A release in the empty space below (or above) the rows, but still
      // inside the pane being dragged in. The index needs no special case: it
      // counts the midpoints the pointer has passed, so a release under every
      // row already comes out as the last index, and one above them as 0.
      //
      // l.pane is only set when the list OPTED IN, never on the geometry alone
      // -- for the tab list this same release means "dragged out of this
      // window", and committing it is the KAN-132 defect isInsideList was
      // written to stop. The tab list spans every window in the pane, so the
      // pane is no boundary for it at all.
      const paneBox = l.pane?.getBoundingClientRect();
      const releasedInPane =
        paneBox !== undefined &&
        l.lastY >= paneBox.top &&
        l.lastY <= paneBox.bottom &&
        l.lastX >= paneBox.left &&
        l.lastX <= paneBox.right;

      // The list's own extent, taken from the DRAWN list so a group's title
      // row counts as part of it (KAN-173). `slots` is already ordered by
      // measured top, so the landing window's first entry is whatever that
      // window's list starts with -- not the first window's, whose chrome sits
      // above every other window's rows.
      const drawnTop = l.slots.find((s) => s.windowId === windowId)?.top;
      if (
        block === null &&
        !isInsideList(rows, dropY, l.height / 2, drawnTop) &&
        !releasedInPane
      ) {
        return undefined;
      }

      // A window the list refuses for this row is refused like a release
      // outside the list (KAN-280): beside the containment check above, never
      // by loosening it. Which windows refuse which rows is the list's rule.
      if (refuses(l, windowId)) return undefined;

      // The count of rows whose midpoint the pointer has passed IS the index
      // the row lands at, because that count indexes the list with the held
      // row already lifted out of it.
      //
      // Rows of unequal height need no special case: the held row displaces
      // every row between its old and new slots by ITS OWN height, whatever
      // theirs are, and the landing index comes from each row's measured
      // midpoint rather than from any assumed row size.
      //
      // Counted over the landing window's rows alone, because that is the list
      // the index is applied to. Counted across the pane it would include
      // every row of every window above (KAN-131, one level up).
      const others = rows.filter((r) => r.id !== l.rowId);
      // KAN-916: a row below a removed band is drawn closed up, and hit there.
      const liftOf = (r: Rect) =>
        closed !== undefined &&
        r.windowId === closed.windowId &&
        (l.slotOfRow[r.index] ?? -1) > closed.lastSlot
          ? closed.by
          : 0;
      const passed = others.filter((r) => dropY > r.mid - liftOf(r)).length;

      // Clamped HERE, in the one decision both the preview and the release
      // read (KAN-280), so the slot drawn is the slot committed. The range is
      // in this same space: this window's rows, the held one lifted out.
      if (landingRange === undefined) {
        return { windowId, index: passed, clamped: false };
      }
      const range = landingRange(l.rowId, windowId);
      // Bounded to the indices that exist: 0, up to one past the last row. An
      // index past them has no slot to draw -- in the row's own window the
      // preview fell back to "nothing moves" while the release committed it.
      const min = Math.max(range.min, 0);
      const max = Math.min(range.max, others.length);
      // A range holding no index that exists is a window nothing can land in.
      if (max < min) return undefined;
      const index = Math.min(max, Math.max(min, passed));
      return { windowId, index, clamped: index !== passed };
    };

    // What a release at `landing` lands ON: the band resolveDrop names under
    // the pointer -- unless the landing was clamped (KAN-280). A clamped
    // landing is not where the pointer is, so the band under the pointer is
    // not its target: marking it, drawing the slot beside it, and committing
    // it with the clamped index would preview "joins G at its head" and
    // release "at the pinned end, into G".
    //
    // THE ONE ANSWER for the preview, the mark and the release alike, so the
    // three cannot drift apart. A refused landing (undefined) still asks, as
    // it always has: nothing commits it, and the mark is the list's to show.
    //
    // Nor a landing that makes a new window, on the header's target
    // (KAN-361) or in the trailing block (KAN-366 B): a new window holds no
    // band to join, and the band nearest the pointer is in a window the row
    // is not going to -- or, for an adopted group, its own phantom's.
    // KAN-822. Answers resolveDrop's whole DropTarget: beside the band, the nearest folded band below the pointer.
    const targetOf = (
      l: NonNullable<typeof live.current>,
      block: HTMLElement | null,
      landing: Landing | undefined,
      closed?: ClosedSpan
    ): DropTarget =>
      (landing?.clamped === true || makesNewWindow(l, landing?.windowId)
        ? undefined
        : resolveDrop?.(
            dropRoot(l, block),
            l.lastX + l.pressOffRowX,
            l.lastY,
            closed && { bandId: closed.bandId, by: closed.by }
          )) ?? NO_TARGET;

    // The span of fixed rows a release at `landing` removes (KAN-169), as
    // slots, with the room it frees. Undefined where nothing is removed.
    const removedSpanOf = (
      l: NonNullable<typeof live.current>,
      landing: Landing | undefined,
      target: string | undefined
    ) => {
      const removed =
        landing === undefined
          ? undefined
          : fixedRowsRemovedBy?.(
              l.rowId,
              landing.index,
              target,
              landing.windowId
            );
      const first =
        removed === undefined ? undefined : l.slotOfFixed.get(removed.first);
      const last =
        removed === undefined ? undefined : l.slotOfFixed.get(removed.last);
      if (
        removed === undefined ||
        first === undefined ||
        last === undefined ||
        first > last
      ) {
        return undefined;
      }
      return {
        bandId: removed.first,
        first,
        last,
        freed: freedByRemoving(
          l.slots,
          first,
          last,
          l.height,
          removed.gapKept,
          l.listTops.get(l.slots[first]?.windowId)
        ),
      };
    };

    // Where a release lands and what on, as DRAWN (KAN-916). A release that
    // removes a band closes the rows below it up, so it is decided again
    // with those rows and bands where they are drawn. The removed band keeps
    // its own box, so the second pass cannot land back in it: the answer
    // depends on the pointer alone, never on the last preview.
    const decide = (
      l: NonNullable<typeof live.current>,
      block: HTMLElement | null
    ): Decided => {
      const resting = landingOf(l, block);
      const restingTarget = targetOf(l, block, resting);
      const span = removedSpanOf(l, resting, restingTarget.bandId);
      const roomHeldOpen =
        span === undefined ? undefined : heldOpenRoomOf(l, span, resting);
      if (
        span === undefined ||
        span.freed === 0 ||
        roomHeldOpen !== undefined
      ) {
        return {
          landing: resting,
          target: restingTarget.bandId,
          foldedBandBelowId: restingTarget.foldedBandBelowId,
          roomHeldOpen,
        };
      }
      const closed: ClosedSpan = {
        bandId: span.bandId,
        windowId: l.slots[span.first]?.windowId,
        lastSlot: span.last,
        by: span.freed,
      };
      const landing = landingOf(l, block, closed);
      const target = targetOf(l, block, landing, closed);
      return {
        landing,
        target: target.bandId,
        foldedBandBelowId: target.foldedBandBelowId,
        roomHeldOpen: undefined,
      };
    };

    // KAN-822 (Important 1). Decided as drawn: a held room opening at the landing draws its window a row taller, every block below a row lower.
    const decideAsDrawn = (
      l: NonNullable<typeof live.current>
    ): Decided & { block: HTMLElement | null } => {
      const block = landingBlock(l);
      const atRest = { block, ...decide(l, block) };
      const own = l.heldWindow?.dataset.dropWindowId;
      if (
        own === undefined ||
        !holdsRoomAtEnd(l, own) ||
        opensHeldRoom(l, atRest)
      )
        return atRest;
      const grownBlock = landingBlock(l, { windowId: own, by: l.footprint });
      if (grownBlock === block) return atRest;
      const asGrown = { block: grownBlock, ...decide(l, grownBlock) };
      return opensHeldRoom(l, asGrown) ? asGrown : atRest;
    };

    // KAN-822 (pick 2B). Whether a release at the end of `own` would hold the held row's emptied room open.
    const holdsRoomAtEnd = (
      l: NonNullable<typeof live.current>,
      own: string
    ): boolean => {
      const atEnd: Landing = {
        windowId: own,
        index: rowsIn(l, own).filter((r) => r.id !== l.rowId).length,
        clamped: false,
      };
      const span = removedSpanOf(l, atEnd, undefined);
      return span !== undefined && heldOpenRoomOf(l, span, atEnd) !== undefined;
    };

    // KAN-822 (pick 2B). Where a decided release is previewed: its landing, the held row's slot, what it lands beside, and its slot.
    const placeOf = (l: NonNullable<typeof live.current>, d: Decided) => {
      const { landing, target, foldedBandBelowId, roomHeldOpen } = d;
      // KAN-949 (spec 11). A list's own drag on a New window box it draws for
      // itself (liveNewWindowLandings) is previewed as going nowhere: the room it
      // left stays open where it was, so nothing moves while the user aims.
      // The release still lands as a new window, and the box is still lit.
      const previewed =
        landing?.windowId !== undefined &&
        l.ownNewWindowIds.includes(landing.windowId)
          ? undefined
          : landing;
      const from = l.slotOfRow[l.fromIndex] ?? l.fromIndex;
      const listed =
        previewed === undefined
          ? undefined
          : landsBesideFixedRow?.(
              l.rowId,
              previewed.index,
              target,
              previewed.windowId,
              foldedBandBelowId
            );
      // KAN-822 (pick 2B). Loose under its held row in a room held open: its own room, in front of the band below, folded or open.
      const heldBottom =
        (l.rects[l.fromIndex]?.top ?? 0) + (l.rects[l.fromIndex]?.height ?? 0);
      const beside: FixedRowLanding | undefined =
        roomHeldOpen !== undefined &&
        contentY(l, l.lastY) > heldBottom &&
        listed?.side === 'before' &&
        (listed.fixedRowId === roomHeldOpen.bandId ||
          listed.fixedRowId === roomHeldOpen.belowBandId)
          ? { fixedRowId: roomHeldOpen.belowBandId, side: 'before' }
          : listed;
      // The slot the list's fixed-row answer names, where this list can find
      // it. BOTH branches need it: to resolve the landing slot, and to know the
      // answer was USED before adding its offset (KAN-167) -- insertionSlotOf
      // and slotLandingBeside both fall back to the row index without it.
      const fixedSlot =
        beside === undefined ? undefined : l.slotOfFixed.get(beside.fixedRowId);
      const to =
        fixedSlot === undefined || beside === undefined
          ? slotOfLanding(l, previewed, from)
          : slotLandingBeside(from, fixedSlot, beside.side);
      return { previewed, from, beside, fixedSlot, to };
    };

    // KAN-822 (ruling C). A join onto a folded band: the band's wash says where, as a New window target's light does.
    const joinsFoldedBandOf = (
      previewed: Landing | undefined,
      target: string | undefined
    ) =>
      previewed !== undefined &&
      target !== undefined &&
      [
        ...(containerRef.current?.querySelectorAll<HTMLElement>(
          '[data-band-id]'
        ) ?? []),
      ].some((band) => band.dataset.bandId === target && isBandFolded(band));

    // KAN-822 (pick 2B). A held room that opens again at a landing past it, in its own window: that window is drawn a row taller.
    const opensHeldRoom = (
      l: NonNullable<typeof live.current>,
      d: Decided
    ): boolean => {
      if (d.roomHeldOpen === undefined) return false;
      const { previewed, from, to } = placeOf(l, d);
      return (
        previewed?.windowId === l.heldWindow?.dataset.dropWindowId &&
        !joinsFoldedBandOf(previewed, d.target) &&
        landingDeltaOf(l.slots, from, to) > 0
      );
    };

    // KAN-822 (Important 1). Every window block after the held row's own, the trailing block too, `by` px down.
    const shiftsOfBlocksBelow = (
      l: NonNullable<typeof live.current>,
      by: number
    ): Record<string, number> =>
      windowShiftsAcross(
        windowBlocksIn(containerRef.current).flatMap((b) =>
          b.dataset.dropWindowId === undefined ? [] : [b.dataset.dropWindowId]
        ),
        l.heldWindow?.dataset.dropWindowId ?? '',
        by
      );

    // KAN-822 (pick 2B, R1). A lone tab's emptied band keeps its room while the release lands in its window, if a band follows it there.
    const heldOpenRoomOf = (
      l: NonNullable<typeof live.current>,
      span: { bandId: string; last: number },
      landing: Landing | undefined
    ): HeldOpenRoom | undefined => {
      const windowId = l.slots[span.last]?.windowId;
      const below = l.slots[span.last + 1];
      return landing !== undefined &&
        landing.windowId === windowId &&
        below !== undefined &&
        below.windowId === windowId &&
        l.slotOfFixed.has(below.key)
        ? { bandId: span.bandId, belowBandId: below.key }
        : undefined;
    };

    // KAN-379 D3. The collapsed window landed in, with the pointer on its title row.
    const dwellTarget = (
      l: NonNullable<typeof live.current>,
      block: HTMLElement | null,
      landing: Landing | undefined
    ): HTMLElement | null =>
      keepWindowOpen !== undefined &&
      block !== null &&
      landing !== undefined &&
      landing.windowId === block.dataset.dropWindowId &&
      isWindowCollapsed(block) &&
      isOnBlock(block, l.lastX, l.lastY)
        ? block
        : null;

    // KAN-379 D1. The window opens when its title's sweep ends; a paused one holds it.
    const dwellOn = (l: LiveDrag, block: HTMLElement | null) => {
      if (l.dwell === block) return;
      endDwell(l);
      const windowId = block?.dataset.dropWindowId;
      if (block === null || windowId === undefined) return;
      l.dwell = block;
      block.setAttribute('data-spring-dwell', '');
      const sweep = block
        .getAnimations({ subtree: true })
        .find(
          (a) =>
            a instanceof CSSAnimation && a.animationName === SPRING_SWEEP.name
        );
      sweep?.finished.then(
        () => {
          // A sweep can finish in the frame after the drag ends, before style drops it.
          if (live.current !== l || l.dwell !== block) return;
          endDwell(l);
          springOpenWindow(windowId);
        },
        // Cancelled: the pointer left, or the drag ended.
        () => undefined
      );
    };

    // Returns the target this preview was drawn for, so the drop-target
    // notifier in onMoveEvent marks exactly that band, at this SAME pointer
    // position, instead of re-running the hit test -- see the perf note on
    // landingBlock -- or deciding the target a second time (KAN-280).
    const update = (
      l: NonNullable<typeof live.current>
    ): string | undefined => {
      // Where the release would be refused, preview the row going back where
      // it came from: no row steps aside, and its own slot stays open.
      //
      // REFUSED AND "LANDS WHERE IT STARTED" ARE NOT THE SAME STATE, and this
      // used to conflate them (KAN-172). Falling back to the from-index was
      // enough while a preview was built from an index alone, because to ===
      // from then says "nothing moves". It stopped being enough once a drop
      // could change a row's GROUP without changing its index: for a tab that
      // is already its group's first member, the fallback still satisfies the
      // leaving rule, so a refused release drew a full membership-change
      // preview and promised a move that never came.
      //
      // `target` is what a release HERE would land ON, asked once and spent
      // twice (KAN-164, KAN-166): the list is told when the answer changes,
      // and the landing placeholder is corrected by whatever it implies.
      // Asked on every move, because a drop can change more than an index --
      // a tab released inside a group's band joins that group.
      // The block is computed ONCE for this whole move and threaded down, not
      // re-read by landingOf and dropRoot separately -- see the perf note on
      // landingBlock above.
      const decided = decideAsDrawn(l);
      const { block, landing, target, foldedBandBelowId, roomHeldOpen } =
        decided;

      // Which window a release here lands in, told to the list on change
      // only (KAN-350: a New window target lights up while it is the
      // landing). Here rather than in onMoveEvent, because auto-scroll moves
      // the list under a still pointer and can change it too.
      if (landing?.windowId !== l.landingWindow) {
        l.landingWindow = landing?.windowId;
        onLandingWindowChange?.(l.landingWindow, containerRef.current);
      }

      dwellOn(l, dwellTarget(l, block, landing));

      // The whole preview in the list AS DRAWN, decided once (KAN-166). The
      // shifts, the frame and the landing slot all come off this one pair of
      // indices, so there is no second derivation to disagree with the first --
      // which is exactly how the slot came to be drawn on an occupied row.
      const { previewed, from, beside, fixedSlot, to } = placeOf(l, decided);
      // What the drop REMOVES (KAN-169): a span of fixed rows the list says
      // will not survive this release -- a group's title row and tail marker,
      // while its only member is held outside it. Nothing the shifts below can
      // express on their own: they move slots, and every slot they know about
      // was measured at drag start and survives to the drop. So the span is
      // named, the room it gives back is measured between the slots either
      // side of it, and every slot below closes up by that much ON TOP OF
      // whatever the held row's own move does to it. Two events, summed.
      //
      // Asked only where a release lands: a refused one changes nothing, and
      // must not preview a group vanishing (the KAN-172 lesson, again).
      // KAN-822 (pick 2B). A room held open draws its band still there.
      const removedSpan =
        roomHeldOpen !== undefined
          ? undefined
          : removedSpanOf(l, previewed, target);
      const span =
        removedSpan === undefined
          ? undefined
          : {
              ...removedSpan,
              // Every fixed row in the span, for whoever draws them. The one
              // ROW in it is the held one, which is not drawn there anyway.
              keys: l.slots
                .slice(removedSpan.first, removedSpan.last + 1)
                .map((s) => s.key)
                .filter((key) => l.slotOfFixed.has(key)),
            };
      const closingUp =
        span === undefined ? {} : removalShifts(l.slots, span.last, span.freed);

      // What the drop does to the GAP BETWEEN TWO BANDS (KAN-187), which is
      // neither a move nor a removal: two adjacent bands share one wide gap,
      // and a loose row between them makes each keep its own margin instead.
      // Asked only where a release lands, like the removal above.
      const gapChanges =
        previewed === undefined
          ? []
          : (gapChangesBy?.(
              l.rowId,
              previewed.index,
              target,
              previewed.windowId,
              foldedBandBelowId
            ) ?? []);
      // Each resolved to the band's own title row, which is the first thing
      // the gap above it displaces. A band this list cannot place is dropped
      // rather than guessed at.
      const gapAnchors = gapChanges.flatMap((change) => {
        const anchor = l.slotOfFixed.get(change.bandId);
        return anchor === undefined ? [] : [{ anchor, delta: change.delta }];
      });
      // Summed, not replaced: one release can close a gap where the row came
      // from and open one where it lands, and putting a row back where it was
      // emits both for the same band, which cancel to nothing.
      const gapping = gapAnchors.reduce<Record<string, number>>(
        (acc, { anchor, delta }) =>
          summed(acc, gapChangeShifts(l.slots, anchor, delta)),
        {}
      );
      const besides = summed(closingUp, gapping);

      // How far a landing at slot `at` is carried by those gap changes: only
      // ones in the window it lands in, and only where the row settles among
      // the slots that actually moved.
      //
      // "AT the anchor" IS AMBIGUOUS in the same-window branch, and that is
      // the whole subtlety. slotLandingBeside compresses both sides of a
      // title row to one index, so a row landing in the GAP ABOVE the band
      // and a row landing INSIDE it at its head arrive at the same `at`. The
      // first takes the band's old place and lets it move away beneath it;
      // the second goes with it. Only the side the list named tells them
      // apart -- measured, applying it to both put the ghost 4px out on every
      // drop into the gap. The cross-window branch has no such ambiguity:
      // insertionSlotOf spends a whole index on `after`.
      const gapCarriedTo = (at: number, landsInsideFixed: boolean) =>
        gapAnchors.reduce(
          (total, { anchor, delta }) =>
            l.slots[anchor]?.windowId === previewed?.windowId &&
            (at > anchor || (landsInsideFixed && fixedSlot === anchor))
              ? total + delta
              : total,
          0
        );

      let shifts: Record<string, number>;
      let landingDelta: number;
      // Which WINDOW BLOCKS move, so the destination has somewhere to put the
      // row (KAN-184). Empty for every landing inside one window.
      let windowShifts: Record<string, number> = {};
      // Where the outline over the room the row leaves is drawn (KAN-354 C3
      // A) -- see DragState.sourceRoomDelta. Null unless set below.
      let sourceRoomDelta: number | null = null;
      // KAN-822 (ruling C). A join onto a folded band has no slot to show.
      const joinsFoldedBand = joinsFoldedBandOf(previewed, target);
      l.joinsFoldedBand = joinsFoldedBand;
      l.roomHeldOpen = roomHeldOpen !== undefined;
      if (joinsFoldedBand) {
        // The source closes up behind the row and nothing opens; a room held open (pick 2B) does not close.
        shifts =
          roomHeldOpen !== undefined
            ? besides
            : summed(closingShifts(l.slots, from, l.footprint), besides);
        landingDelta = 0;
      } else if (
        previewed !== undefined &&
        previewed.windowId !== undefined &&
        previewed.windowId !== l.heldWindow?.dataset.dropWindowId
      ) {
        // Into ANOTHER window: each window previewed in its own frame, not one
        // range across both (KAN-132) -- see previewShiftsAcross for what the
        // single range drew.
        //
        // A new window is another window too (Q2 ii): a new first window on
        // the header's target (KAN-361), with no block and no rows, and a
        // new last window in the trailing block (KAN-366 B), with no rows.
        // Neither is in windowOrder. The source closes up behind the row,
        // with no outline (KAN-378 C, below), and nothing else moves --
        // windowShiftsAcross makes room in no block for a window the order
        // does not hold -- and no slot is drawn (landingSlotShown).
        const at = insertionSlotOf(l, previewed, beside);
        // The span is in the SOURCE window, so only its shifts change: the
        // landing is measured in the destination's frame and the source keeps
        // its box (KAN-184), the freed room showing as a gap inside it.
        shifts = summed(
          previewShiftsAcross(
            l.slots,
            from,
            previewed.windowId,
            at,
            l.footprint
          ),
          besides
        );
        landingDelta = landingDeltaAcross(
          l.slots,
          from,
          previewed.windowId,
          at,
          l.windowBottoms.get(previewed.windowId)
        );
        // The same correction a landing in the row's OWN window takes
        // (KAN-167). A tab arriving from another window is never in the
        // destination's indices, so the list answers that window's edges as an
        // arrival from below -- and the slot those answers name is a band's
        // measured edge, which includes margin a loose tab does not pay.
        // Measured: promised 66, rested at 64.
        //
        // Guarded like the same-window branch: without the fixed slot,
        // insertionSlotOf fell back to the row index and the offset would
        // describe a slot that was not taken.
        if (fixedSlot !== undefined) landingDelta += beside?.offset ?? 0;
        landingDelta += gapCarriedTo(at, false);
        windowShifts = windowShiftsAcross(
          l.windowOrder,
          previewed.windowId,
          l.footprint
        );
        // The room the row leaves is at the BOTTOM of its own window, not
        // at its place: previewShiftsAcross closes the source up below the
        // row, and the source keeps its box (KAN-184). One row of it is
        // outlined, the held row's own box, bottom-aligned to the lowest
        // slot the source drew at drag start. Where the room is taller (a
        // group's only member leaving, KAN-169) the rest of it stays bare.
        //
        // Only for a drag shown by its OWN card (`l.card`), which an adopted
        // drag never has -- its card is the carry's. A visible held row needs
        // no help, and an adopted carry's source is the trailing block it
        // rests in, which the drop does not leave one row shorter: it
        // removes the phantom.
        // Not `heldShownAsCard`, which is true for an adopted drag too.
        // KAN-378 C: not while a New window target is lit, where it read
        // as the landing.
        const heldRect = l.rects[l.fromIndex];
        if (
          !makesNewWindow(l, previewed.windowId) &&
          l.card !== null &&
          heldRect !== undefined
        ) {
          const sourceBottom = l.slots.reduce(
            (bottom, s) =>
              s.windowId === heldRect.windowId
                ? Math.max(bottom, s.top + s.height)
                : bottom,
            heldRect.top + heldRect.height
          );
          sourceRoomDelta = sourceBottom - (heldRect.top + heldRect.height);
        }
      } else {
        const travel = landingDeltaOf(l.slots, from, to);
        // KAN-822 (pick 2B). Past its own room, a room held open stays: what it passed holds still, and room opens at the landing.
        const reopens = opensHeldRoom(l, decided);
        shifts = summed(
          previewShifts(l.slots, from, to, l.footprint),
          reopens
            ? summed(reopeningShifts(l.slots, from, l.footprint), besides)
            : besides
        );
        landingDelta = travel + (reopens ? l.footprint : 0);
        // KAN-822 (Important 1). The window is a row taller, so every block below it, New window too, moves down a row.
        if (reopens) windowShifts = shiftsOfBlocksBelow(l, l.footprint);
        // The slot is a measured edge of the drawn list, and where that edge
        // is a band's it includes spacing a loose row will not pay (KAN-167).
        // How much is the list's to say -- see FixedRowLanding.offset. Only
        // where the answer was USED: a fixed row this list cannot find fell
        // back to the row index above, and the offset describes a slot that
        // was not taken.
        if (fixedSlot !== undefined) landingDelta += beside?.offset ?? 0;
        // Landing BELOW the removed span, the row settles among rows that have
        // closed up, and its slot comes up with them. Landing above it or at
        // its head, nothing between the row and its slot has moved.
        if (span !== undefined && to > span.last) landingDelta -= span.freed;
        // The held row settles among rows a gap change has moved (KAN-187),
        // so its slot moves with them. Measured: leaving the gap between two
        // bands and landing below them put the slot 4px out too.
        landingDelta += gapCarriedTo(to, beside?.side === 'after');
      }

      // The box of the row a release here lands as (KAN-364): a member's
      // inside the band `target` names -- the same answer the preview, the
      // band's mark and the release use -- a loose row's anywhere else. The
      // slot is drawn inside the held row, so it takes the difference.
      const heldEdges = l.rects[l.fromIndex]?.edges;
      const landingEdges =
        (target === undefined ? l.looseEdges : l.memberEdges.get(target)) ??
        null;
      // A refused release goes back where it came from, so its slot is the
      // held row's own box: no band is named under a refused pointer, and the
      // loose box is wrong for a held member (measured: 435.5 for al0's
      // 451.5, over its band's colour bar).
      const landingInset =
        previewed === undefined ||
        heldEdges === undefined ||
        landingEdges === null
          ? NO_INSET
          : {
              left: landingEdges.left - heldEdges.left,
              right: heldEdges.right - landingEdges.right,
            };

      l.shown = {
        rowId: l.rowId,
        // The scroll delta is part of the travel. The held row lives inside the
        // scroller, so scrolling moves it with the content; without this term
        // it would slide out from under the pointer by exactly the distance
        // auto-scroll just travelled.
        offset:
          l.lastY - l.startY + (l.scroller?.scrollTop ?? 0) - l.startScrollTop,
        footprint: l.footprint,
        shifts,
        landingDelta,
        windowShifts,
        // The held row and its landing slot are drawn INSIDE blocks that this
        // same preview may have moved (KAN-184), so both have to be told by how
        // much or they ride along: the row would stop tracking the pointer, and
        // the ghost would sit a row away from the landing it names.
        heldWindowShift:
          windowShifts[l.heldWindow?.dataset.dropWindowId ?? ''] ?? 0,
        landingWindowShift: windowShifts[previewed?.windowId ?? ''] ?? 0,
        removedFixedRows: span?.keys ?? [],
        // A card is up for the held row: this drag's own, or the carry's an
        // adopted drag came from (KAN-354).
        heldShownAsCard: l.card !== null || l.adopted,
        sourceRoomDelta,
        landingInset,
        // Nor for a landing that makes a new window (KAN-361, KAN-366 B):
        // the lit target is what shows where the row goes, and the slot
        // would be drawn in the list -- or at an adopted phantom's own place
        // in the trailing block -- where it is not going.
        landingSlotShown:
          !makesNewWindow(l, previewed?.windowId) &&
          !(l.adopted && previewed === undefined) &&
          !joinsFoldedBand,
        newlyMeasured: l.newlyMeasured,
        settling: false,
      };
      setDrag(l.shown);
      l.newlyMeasured = new Set();

      return target;
    };

    // The preview at the pointer, and the band it marks.
    const previewAndMark = (l: NonNullable<typeof live.current>) => {
      // The target update() drew this preview for, at this SAME pointer
      // position -- marked below rather than decided again, so the band that
      // lights up is the one the preview and the release use (KAN-280), and
      // no second hit test runs (see the perf note on landingBlock).
      const target = update(l);

      if (onDropTargetChange && resolveDrop) {
        // Compared and forwarded as `.bandId`, not the object resolveDrop
        // returned: a fresh object compares unequal on every pointermove even
        // when nothing the caller cares about changed, which would fire
        // onDropTargetChange every move instead of only on a real change
        // (KAN-164's whole point). onDropTargetChange's contract is
        // unchanged by KAN-132 -- it still names a band, not a window.
        if (target !== l.dropTarget) {
          l.dropTarget = target;
          // The whole list, not the window the target is in: the mark being
          // replaced may sit in the window the pointer has just left (KAN-132).
          onDropTargetChange(target, containerRef.current);
        }
      }
    };

    // Drag the list along when the pointer is held near its edge, so a target
    // that is off screen can be reached at all (KAN-152). Speed ramps with how
    // deep into the edge zone the pointer is, which makes a small correction
    // near the boundary possible and a long haul quick.
    const step = (l: NonNullable<typeof live.current>): number => {
      const box = l.scroller?.getBoundingClientRect();
      if (!l.scroller || !box) return 0;
      return edgeScrollStep(box, l.lastY);
    };

    const autoScroll = () => {
      const l = live.current;
      scrollFrame.current = 0;
      if (!l?.started || !l.scroller) return;

      const delta = step(l);
      if (delta !== 0) {
        const before = l.scroller.scrollTop;
        // Clamped against the limit captured at pointer-down, never a live one:
        // but depending on that makes correctness a property of the environment
        // instead of this function -- and the value is read back below to decide
        // whether to keep going, so an unclamped write would report progress
        // that never happened.
        l.scroller.scrollTop = Math.max(
          0,
          Math.min(l.maxScroll, before + delta)
        );
        // Only keep going while the list is actually moving. At either end it
        // is not, and a loop that cannot make progress is a spinning frame.
        if (l.scroller.scrollTop !== before) update(l);
      }
      scrollFrame.current = requestAnimationFrame(autoScroll);
    };

    // Ends this area's drag without committing it and without touching the
    // drag hold, the published kind or click suppression -- whoever takes the
    // drag on from here (a carry, KAN-350) owns all three. finish() for a
    // refused release, minus those three. Nor the New window marker
    // (KAN-361): a tab or group carry writes its own, and endCarry ends it.
    // KAN-949. However a drag this list was told about ends -- released, cancelled, handed off to a carry.
    const tellLetGo = (l: LiveDrag) => {
      if (!l.toldHeld) return;
      l.toldHeld = false;
      onHeldChange?.(undefined);
    };

    const letGo = (l: LiveDrag) => {
      live.current = null;
      setDrag(null);
      tellLetGo(l);
      hideDragCard(cardOwner);
      if (scrollFrame.current) {
        cancelAnimationFrame(scrollFrame.current);
        scrollFrame.current = 0;
      }
      l.heldEl?.removeAttribute('data-drag-held');
      // The windows it opened stay open: the carry is the same gesture (D6).
      endDwell(l);
      if (l.dropTarget !== undefined)
        onDropTargetChange?.(undefined, containerRef.current);
      if (l.landingWindow !== undefined)
        onLandingWindowChange?.(undefined, containerRef.current);
    };

    // Ends this area's drag and starts a carry of what it held (KAN-350), or
    // returns false and changes nothing when the list has nothing to hand.
    //
    // letGo: the carry takes over the drag hold (a change another page made
    // must still wait -- the carry is the same gesture), the published drag
    // kind (a window carry keeps every window folded), and the click
    // suppression (the CarryLayer swallows the release's click; this area may
    // be gone by then).
    //
    // The scroll this list had at the press is handed over too, to put back
    // if the carry is CANCELLED (KAN-157; every list since KAN-406). Not now:
    // the kind is still published, so a write now would lay out against the
    // folded list, the very thing KAN-157 puts it back from. See endCarry.
    //
    // An ADOPTED drag hands back the carry it came from, unchanged: its
    // source's card and the source's scroll to put back stay as they are.
    // Starting a carry afresh here would replace both with this pane's --
    // and the phantom has nothing of its own to hand.
    // KAN-1064. An open one too: Currently open takes it back over as a copy (carryCopiesIntoOpenNow).
    const copyStartsCarry = (rowId: string): boolean =>
      copyKeyHeld() && (carryOut?.(rowId) ?? null) !== null;

    const handOff = (l: LiveDrag, x: number, y: number): boolean => {
      if (l.adopted) {
        letGo(l);
        // KAN-367. Before the owner: the render it causes takes the layer's listener away before it hears this move.
        moveCarry(x, y);
        setCarryOwner('layer');
        return true;
      }
      const out = carryOut?.(l.rowId) ?? null;
      if (out === null) return false;
      const scroller = l.scroller;
      const scrollTopAtPress = l.scrollTopAtPress;
      const rowId = l.rowId;
      // The carry starts BEFORE letGo hides this drag's card (KAN-354).
      // CarryLayer draws `carry ?? dragCard` in one element, so with the
      // carry already on when the drag card goes, there is no moment with
      // neither -- whatever React batches -- and the element the user is
      // dragging is the one the carry keeps: never removed, never redrawn.
      // The other way round, any render that fell between the two would
      // unmount it.
      startCarry(
        out.item,
        out.card,
        x,
        y,
        scroller === null
          ? undefined
          : () => {
              // Only onto the list that handed the row off, drawing it again:
              // a cancel shows the source again (KAN-406), unless it is gone.
              if (rows.current.has(rowId))
                scroller.scrollTop = scrollTopAtPress;
            },
        l.pressOffRowX
      );
      letGo(l);
      return true;
    };

    // A band's own box, where a loose row sits when none is drawn (KAN-364).
    const anyBandEdges = (): Edges | null => {
      const box = containerRef.current
        ?.querySelector('[data-band-id]')
        ?.getBoundingClientRect();
      return box === undefined ? null : { left: box.left, right: box.right };
    };

    // The moment a drag actually starts: publish, hold, mark, measure, and
    // re-anchor the grab. What a press does once it passes the activation
    // distance, and what an adoption does at once (KAN-350) -- one function,
    // so an adopted drag is measured by exactly the rules a pressed one is,
    // in its own layout, afresh every time.
    const activate = (l: LiveDrag) => {
      // At rest before anything is measured: rows still easing home from the last drag would be read mid-slide.
      settleSlides(containerRef.current);
      // BEFORE the measurement, not after (KAN-153). A window drag collapses
      // every tab list via CSS, which changes every row's height -- and this
      // writes the attribute straight to the DOM, so the
      // getBoundingClientRect calls below flush style and layout and read the
      // COLLAPSED boxes. Measure first and every midpoint would describe a
      // layout that no longer exists.
      l.started = true;
      // KAN-887. A room the last drag here kept goes now, in the task that
      // gives a tab or group drag its own (below): nothing moves. A window
      // drag folds every window, which moves everything anyway.
      releaseKeptRoom(paneOf(rows.current.get(l.rowId) ?? null));
      setDragging(true, dragKind);
      // KAN-361 (N1 B). The New window target swaps in for the session
      // header's toolbar row, by CSS keyed on this -- so it is on before the
      // rects below are read, like the kind, and drawn in the very frame the
      // drag starts: no React render can lag it (KAN-355, KAN-359). Same
      // box, so the swap moves nothing those rects describe.
      //
      // An adopted drag writes it too, though its carry already did, for the
      // reason an adoption publishes the kind again (below): on before
      // anything is measured, however the drag began. Its end clears nothing
      // (finish): the carry's is the write that lasts, and endCarry ends it.
      //
      // With the trailing block's row of room (KAN-366 Q4) only when the list
      // already scrolled at the press: `maxScroll` is still the press's here,
      // read before anything this drag changes. A list that fits would gain a
      // scrollbar at the pick-up. Never for an adoption, whose carry decided
      // when it started.
      if (offersNewWindow) {
        setDragNewWindow(true, !l.adopted && l.maxScroll > 0);
      }
      // KAN-394 N1 (revised). Only a drag that can hand off to a carry; an adopted one's carry wrote it.
      const out = l.adopted ? null : (carryOut?.(l.rowId) ?? null);
      if (out !== null) setDragNewSession(true);
      // KAN-614. And New window, for what its carry would show it for (startCarry): Open now offers none of its own.
      if (out !== null && pickOf(out.item).kind !== 'window') {
        setDragNewWindow(true);
      }
      // KAN-279 D12. From here until the drag ends, a change this page did
      // not make waits (dragHold): applying it would move the list under
      // rects measured once, below.
      //
      // Not for an adopted drag (KAN-350): the carry it came from already
      // holds, and ends the hold when it ends. The kind above is published
      // again all the same -- it is the carry's own, so this writes nothing
      // new -- because the rule is that the kind is on BEFORE anything is
      // measured, and an adoption measures.
      if (!l.adopted) beginDragHold();
      // KAN-949. The list is told which row it holds before anything below is
      // measured, so what it draws for that row (Currently open's New window
      // boxes) is laid out when the rects are read. An adoption's carry has
      // already drawn its own.
      if (!l.adopted && onHeldChange !== undefined) {
        l.toldHeld = true;
        onHeldChange(l.rowId);
      }
      // KAN-950. What the list drew for that row can tip a list that fit
      // over its end (Currently open's box below its last window): as
      // giveRoomIfTight does for the saved list (KAN-944), it scrolls for this
      // drag alone, its bar kept off before anything is measured, so holding
      // at the bottom edge brings the box into view.
      if (l.toldHeld && l.scroller === null) {
        const fit = fittingOf(paneOf(rows.current.get(l.rowId) ?? null));
        const overflow =
          fit === null ? 0 : fit.contentHeight - fit.pane.clientHeight;
        if (fit !== null && overflow > 0) {
          fit.pane.setAttribute('data-drag-fits', '');
          l.scroller = fit.pane;
          l.fitsWithoutRoom = true;
          l.maxScroll = overflow;
          if (!scrollFrame.current) {
            scrollFrame.current = requestAnimationFrame(autoScroll);
          }
        }
      }

      // Which row is held, for rules that apply to it alone (KAN-160: a
      // group drag compresses only the held group). Written straight to the
      // DOM like the kind above, and before the measurement below, so the
      // rects read the compressed layout. React never touches it, so a
      // re-render cannot drop it (KAN-159).
      l.heldEl = rows.current.get(l.rowId) ?? null;
      l.heldEl?.setAttribute('data-drag-held', '');
      l.heldWindow = windowOf(l.heldEl);
      // KAN-704. A press left of the held row's box, on its drag dots. Read
      // here with the rest, after the kind is published; across, nothing the
      // collapse changes. An adoption's start is only where the carry's
      // pointer came in, so it takes the press's from the carry (KAN-706).
      if (l.adopted) {
        l.pressOffRowX = currentCarry()?.pressOffRowX ?? 0;
      } else if (l.heldEl) {
        const rowLeft = l.heldEl.getBoundingClientRect().left;
        if (l.startX < rowLeft) l.pressOffRowX = rowLeft - l.startX;
      }
      // KAN-366 Q4. In a list given no room, the space free below its last
      // window (publishNewWindowFree), which decides whether it needs some.
      // After the held row is marked, so a held group is measured folded
      // (KAN-160). An adoption's carry published it for the session it
      // shows.
      if (offersNewWindow && !l.adopted) {
        publishNewWindowFree(paneOf(l.heldEl), l.maxScroll > 0);
        giveRoomIfTight(l);
      }
      l.receiverAt =
        carryOut !== undefined || l.adopted ? measureCarryReceivers() : null;
      // KAN-361. The header's New window target, read once here like the
      // receivers above, and AFTER the marker that draws it: a target that
      // is not drawn is no landing, so read before the marker it would
      // never be one.
      const own =
        !l.adopted && liveNewWindowLandings?.offers(l.rowId) === true
          ? liveNewWindowLandings
          : undefined;
      const header = l.adopted ? adoptedHeaderLanding : own?.header;
      l.isOnNewFirstWindow = offersNewWindow
        ? measureNewFirstWindowTarget(document)
        : (header?.measure() ?? null);
      l.newFirstWindowId = header?.windowId ?? NEW_FIRST_WINDOW;
      l.ownNewWindowIds =
        own === undefined ? [] : [own.header.windowId, own.endWindowId];
      // P1. The sides of the box the list hands off outside, read once like the receivers.
      // A box with no width is not laid out: it has no sides to cross.
      const paneBox = handsOffOutside?.()?.getBoundingClientRect();
      l.besidePane =
        paneBox === undefined || paneBox.width === 0
          ? null
          : (x) => x < paneBox.left || x >= paneBox.right;

      // RE-READ AFTER THE COLLAPSE, and this is load-bearing (KAN-154).
      // Folding the windows shut can make the list shorter than its viewport,
      // and the browser then clamps scrollTop to fit -- measured, 404 -> 0 on
      // a five-window session scrolled to the bottom. The value captured at
      // pointer-down describes a scroll position that no longer exists, and
      // using it puts every midpoint AND the held row's offset out by exactly
      // that much: the row lands 316px above the pane, off screen, and the
      // drop index is computed against a list nobody is pointing at.
      //
      // Reading it here, after the attribute is set and the rects below have
      // forced layout, is what keeps the measurement and the pointer in one
      // consistent frame.
      l.startScrollTop = l.scroller?.scrollTop ?? 0;

      // Measured once, at the moment the drag actually starts: reading rects
      // on every move would report positions already displaced by the shifts
      // this drag is applying.
      //
      // Stored in content space, so auto-scrolling the list afterwards leaves
      // them valid rather than silently wrong.
      l.rects = rowIds.map((id, index) => {
        const el = rows.current.get(id);
        const r = el?.getBoundingClientRect();
        return {
          id,
          index,
          mid: r ? r.top + r.height / 2 + l.startScrollTop : 0,
          height: r?.height ?? 0,
          top: r ? r.top + l.startScrollTop : 0,
          windowId: windowOf(el)?.dataset.dropWindowId,
          edges: { left: r?.left ?? 0, right: r?.right ?? 0 },
          bandId: bandOf(el),
        };
      });
      ({ memberEdges: l.memberEdges, looseEdges: l.looseEdges } = landingBoxes(
        l.rects,
        l.fromIndex,
        anyBandEdges()
      ));
      // The list AS DRAWN (KAN-166) -- see drawnList.
      l.fixed = fixedRowSelector
        ? [
            ...(containerRef.current?.querySelectorAll<HTMLElement>(
              fixedRowSelector
            ) ?? []),
          ].flatMap((el) => {
            const key = el.dataset.fixedRowId;
            if (key === undefined) return [];
            const box = el.getBoundingClientRect();
            return [
              {
                key,
                top: box.top + l.startScrollTop,
                // A group's tail marker measures 0 here, by design: it holds a
                // place in this list without occupying any (KAN-176).
                height: box.height,
                windowId: windowOf(el)?.dataset.dropWindowId,
              },
            ];
          })
        : [];
      ({
        slots: l.slots,
        slotOfRow: l.slotOfRow,
        slotOfFixed: l.slotOfFixed,
      } = drawnList(l.rects, l.fixed));

      // Where each window starts and ends, for a list whose rows sit in
      // windows (KAN-132). In the same frame as the rects, like everything
      // above.
      l.windowBottoms = new Map();
      l.windowTops = new Map();
      l.foldedWindows = new Set();
      l.windowOrder = [];
      if (l.heldWindow) {
        for (const block of windowBlocksIn(containerRef.current)) {
          const id = block.dataset.dropWindowId;
          if (id === undefined) continue;
          // The trailing block is no window to the order (KAN-366): no
          // preview moves it to make room (windowShiftsAcross). It is blank
          // unless lit, and lit it is the landing, with nothing after it.
          // Moved down by a landing at the last window's end, it was lit
          // (a DOM write) the frame before React drew it home: one frame
          // drawn a row low, past the list's end -- 32px of scroll range in
          // a list that fits, measured.
          if (!isTrailingBlock(block)) l.windowOrder.push(id);
          if (isWindowCollapsed(block)) l.foldedWindows.add(id);
          const box = block.getBoundingClientRect();
          l.windowTops.set(id, box.top + l.startScrollTop);
          l.windowBottoms.set(id, box.bottom + l.startScrollTop);
        }
      }

      // Where each window's rows START (KAN-169), for a removed span with no
      // slot above it: the content top of the box that holds that window's
      // rows, which is where the row below the span will sit once the span is
      // gone. The box is the nearest marked row container above the row --
      // or this area's own container, for a list drawn in one box -- read
      // once per window, in the same frame as everything above.
      l.listTops = new Map();
      for (const r of l.rects) {
        if (l.listTops.has(r.windowId)) continue;
        let el = rows.current.get(r.id) ?? null;
        while (
          el?.parentElement &&
          el.parentElement !== containerRef.current &&
          !isRowContainer(el.parentElement)
        ) {
          el = el.parentElement;
        }
        const holder = el?.parentElement;
        if (!holder) continue;
        const style = getComputedStyle(holder);
        l.listTops.set(
          r.windowId,
          holder.getBoundingClientRect().top +
            (parseFloat(style.paddingTop) || 0) +
            (parseFloat(style.borderTopWidth) || 0) +
            l.startScrollTop
        );
      }

      l.height = l.rects[l.fromIndex]?.height ?? 0;
      // Measured in the same frame as the rects above, and from the element
      // rather than from them -- see footprintOf on why the list order cannot
      // answer this.
      l.footprint = footprintOf(
        rows.current.get(l.rowId) ?? null,
        containerRef.current,
        l.height
      );
      // KAN-822 (Important 1). Asked again once measured: a room held open in the last window moves New window down.
      if (offersNewWindow && !l.adopted && !l.fitsWithoutRoom)
        giveRoomIfTight(l);

      // Re-read now that the list may have collapsed: the limit captured at
      // pointer-down described the expanded content, and auto-scrolling to
      // THAT would run far past the end of a list a third the size.
      if (l.scroller) {
        l.maxScroll = Math.max(
          0,
          l.scroller.scrollHeight - l.scroller.clientHeight
        );
      }
      // Read now, before any row carries a transform (invariant #2).
      l.fittedAtStart = l.scroller ? null : fittingOf(paneOf(l.heldEl));
      // KAN-368. The held row's transform counts as overflow: a list that
      // fits must not draw a scrollbar for it, and narrow every row (App.css).
      paneOf(l.heldEl)?.toggleAttribute(
        'data-drag-fits',
        l.fittedAtStart !== null || l.fitsWithoutRoom
      );

      // Re-anchor the grab. Collapsing moves every row, so the row being held
      // is no longer under the pointer where it was picked up -- without this
      // it jumps away by however much the rows above it shrank. Pinning the
      // pointer to the row's CENTRE rather than preserving the original grab
      // offset is deliberate: that offset was measured against a row that no
      // longer exists at that height, and a centred row is what the drop
      // arithmetic assumes anyway.
      const held = l.rects[l.fromIndex];
      if (held) l.startY = held.mid - l.startScrollTop;
      if (!scrollFrame.current) {
        scrollFrame.current = requestAnimationFrame(autoScroll);
      }

      // The card at the pointer (KAN-354): the row is shown by it from here
      // on, and drawn invisible in its own room (DraggableRow). Only when the
      // list has a card for THIS row -- the rule is "this drag has a card",
      // never "this list has carryOut": the groups list has none for a
      // loose tab. The card is the one a hand-off would carry, so it does
      // not change when the drag reaches the session list.
      //
      // Not for an adopted drag: the carry it came from already shows its
      // card, the same element (CarryLayer), and a second would cover it.
      //
      // Decided here, and NOT shown here (KAN-359): `l.card` is what makes
      // the next setDrag draw the row as hidden (heldShownAsCard), and the
      // card goes up in the commit that does -- see the layout effect below
      // the listeners.
      if (out !== null) l.card = out.card;
    };

    // KAN-379. Patched, not re-measured: a row the preview moved reads displaced.
    const remeasureOpened = (opened: ReadonlySet<string>) => {
      const l = live.current;
      if (!l?.started) return;
      let changed = false;
      let grown = 0;
      for (const windowId of opened) {
        if (!l.foldedWindows.has(windowId)) continue;
        const block = windowBlocksIn(containerRef.current).find(
          (b) => b.dataset.dropWindowId === windowId
        );
        const top = l.windowTops.get(windowId);
        const bottom = l.windowBottoms.get(windowId);
        if (
          block === undefined ||
          isWindowCollapsed(block) ||
          top === undefined ||
          bottom === undefined
        ) {
          continue;
        }
        l.foldedWindows.delete(windowId);

        // Against the block, so its window shift and the scroll both cancel.
        const blockBox = block.getBoundingClientRect();
        const contentTop = (box: DOMRect) => top + box.top - blockBox.top;
        const opens: UnfoldedRow[] = l.rects.flatMap((r) => {
          const el = rows.current.get(r.id);
          if (el === undefined || windowOf(el) !== block) return [];
          const box = el.getBoundingClientRect();
          return [
            {
              id: r.id,
              top: contentTop(box),
              height: box.height,
              edges: { left: box.left, right: box.right },
              bandId: bandOf(el),
            },
          ];
        });
        const fixed = fixedRowSelector
          ? [...block.querySelectorAll<HTMLElement>(fixedRowSelector)].flatMap(
              (el) => {
                const key = el.dataset.fixedRowId;
                if (key === undefined) return [];
                const box = el.getBoundingClientRect();
                return [{ key, top: contentTop(box), height: box.height }];
              }
            )
          : [];

        for (const key of [
          ...opens.map((o) => o.id),
          ...fixed.map((f) => f.key),
        ])
          l.newlyMeasured.add(key);
        const growth = blockBox.height - (bottom - top);
        grown += growth;
        const heldMid = l.rects[l.fromIndex]?.mid;
        ({
          rects: l.rects,
          fixed: l.fixed,
          windowTops: l.windowTops,
          windowBottoms: l.windowBottoms,
          listTops: l.listTops,
          maxScroll: l.maxScroll,
        } = afterUnfold(l, {
          windowId,
          growth,
          rows: opens,
          fixed,
        }));
        ({
          slots: l.slots,
          slotOfRow: l.slotOfRow,
          slotOfFixed: l.slotOfFixed,
        } = drawnList(l.rects, l.fixed));
        // Below the window the held row moved too; it stays under the pointer.
        const movedMid = l.rects[l.fromIndex]?.mid;
        if (heldMid !== undefined && movedMid !== undefined) {
          l.startY += movedMid - heldMid;
        }
        changed = true;
      }
      if (!changed) return;

      // A list that fit may scroll now: its limit is derived, never read live.
      if (l.scroller === null && l.fittedAtStart !== null) {
        l.fittedAtStart.contentHeight += grown;
        const overflow =
          l.fittedAtStart.contentHeight - l.fittedAtStart.pane.clientHeight;
        l.maxScroll = Math.max(0, overflow);
        if (overflow > 0) {
          l.fittedAtStart.pane.removeAttribute('data-drag-fits');
          l.scroller = l.fittedAtStart.pane;
          if (!scrollFrame.current) {
            scrollFrame.current = requestAnimationFrame(autoScroll);
          }
        }
      }

      // A scrollbar the open adds narrows every row; nothing else moves x.
      l.rects = l.rects.map((r) => {
        const box =
          r.height > 0 ? rows.current.get(r.id)?.getBoundingClientRect() : null;
        return box ? { ...r, edges: { left: box.left, right: box.right } } : r;
      });
      ({ memberEdges: l.memberEdges, looseEdges: l.looseEdges } = landingBoxes(
        l.rects,
        l.fromIndex,
        anyBandEdges()
      ));
      // The space below the last window changed, so it may now need room.
      if (offersNewWindow) {
        publishNewWindowFree(paneOf(l.heldEl), hasNewWindowRoom());
        if (!l.adopted) giveRoomIfTight(l);
      }
      previewAndMark(l);
    };
    remeasure.current = remeasureOpened;

    // KAN-350. The pointer has come into this area's pane while a carry is
    // on and the layer drives it: the phantom row standing for the carried
    // item (adoptRowId) becomes this area's drag, as if pressed and dragged
    // past the threshold -- measured now, in this pane's own layout, and
    // re-anchored on the pointer. No threshold, no press, and no second drag
    // hold: the carry's is kept. The carry is then this area's to drive
    // (owner 'area') until it ends or hands back.
    //
    // Inside the pane's box on BOTH axes: a pointer above or below the pane
    // is over neither this list nor the session list.
    const adopt = (x: number, y: number): LiveDrag | null => {
      if (adoptRowId === undefined || disabled) return null;
      if (currentCarry()?.owner !== 'layer') return null;
      const el = rows.current.get(adoptRowId) ?? null;
      const box = paneOf(el)?.getBoundingClientRect();
      if (
        box === undefined ||
        x < box.left ||
        x > box.right ||
        y < box.top ||
        y > box.bottom
      ) {
        return null;
      }
      // KAN-280 Part F. A receiver drawn over the pane (Open now's drawer, narrow) has the carry there: adopting it
      // would hand it straight back on the same move, and again on the next.
      // KAN-815. Unless the phantom is inside the receiver's own region (Open now's pane over its lists).
      const over = carryReceiverAt(x, y);
      if (over !== null && over.region?.()?.contains(el) !== true) return null;
      const l = pressRecord(
        adoptRowId,
        rowIds.indexOf(adoptRowId),
        x,
        y,
        el,
        clampDropToEnds,
        true
      );
      live.current = l;
      activate(l);
      setCarryOwner('area');
      return l;
    };

    const onMoveEvent = (e: PointerEvent) => {
      const l = live.current ?? adopt(e.clientX, e.clientY);
      if (!l) return;
      l.lastX = e.clientX;
      l.lastY = e.clientY;

      if (!l.started) {
        const travelled = Math.hypot(
          e.clientX - l.startX,
          e.clientY - l.startY
        );
        // Below the threshold this is still a click, and the row's own
        // onClick must be allowed to fire untouched.
        if (travelled < ACTIVATION_DISTANCE_PX) return;
        activate(l);
        // P2. Nothing lands here: the drag is a carry from its first move, or nothing.
        if (carryOnly) {
          if (!handOff(l, e.clientX, e.clientY)) finish(false, true);
          return;
        }
        // KAN-1062, KAN-1064. A row pressed with Option/Ctrl held is a copy: a carry from its first move, which
        // this list takes back over on the next one with the original kept in place (copyStartsCarry).
        if (copyStartsCarry(l.rowId) && handOff(l, e.clientX, e.clientY)) {
          return;
        }
      }

      // Onto a carry receiver -- the session list, or Currently open, which
      // opens a copy (KAN-815) -- the drag goes to the carry (KAN-350). For
      // the saved lists ONLY there (KAN-352): anywhere else -- beside the
      // pane, the resize grip on the line between it and Currently open
      // (x 972-984 against a pane ending at 969, measured), above or below it
      // in the auto-scroll overshoot (KAN-152) -- the drag is exactly what it
      // always was: its preview, its landing, its refusal, its auto-scroll. A list with handsOffOutside (Open now,
      // KAN-280 Part F P1) also hands off once the pointer is left or right of
      // the box it names; above or below stays its drag.
      //
      // No box read per move: the receivers were measured when the drag
      // started, and only for a list that can hand off at all.
      //
      // Never on this list's own New window target in the header (KAN-361,
      // Q3 i), which is a receiver too, for a carry the layer drives: asked
      // first, it keeps the drag here, so the list goes on scrolling under a
      // pointer held above it and the landing is the new window.
      if (
        (l.besidePane?.(e.clientX) === true ||
          (l.receiverAt !== null &&
            l.isOnNewFirstWindow?.(e.clientX, e.clientY) !== true &&
            l.receiverAt(e.clientX, e.clientY) !== null)) &&
        handOff(l, e.clientX, e.clientY)
      ) {
        return;
      }

      // The card follows the pointer (KAN-354). After the hand-off, which
      // has hidden it by then: from there the carry moves the same element.
      // A no-op until the card is up (KAN-359): dragCard.ts moves only a
      // card that is on, and only for the area that showed it.
      if (l.card !== null) moveDragCard(cardOwner, e.clientX, e.clientY);

      previewAndMark(l);
    };

    // Where a release lands, or undefined for a release this list refuses.
    //
    // MUST RUN BEFORE THE DRAG KIND IS UNPUBLISHED (KAN-156). The rows were
    // measured in the drag's own layout -- folded, for a window drag -- and the
    // drop has to be judged in that same layout. Unpublishing unfolds every
    // window, and the first layout read after it (scrollTop, below) forces the
    // unfolded layout: measured on a twenty-window session, scrollTop read 385
    // folded and 1200 straight after unpublishing, and a window released
    // mid-pane landed last. The mirror of the rule at activation, where the
    // kind is published BEFORE measuring.
    //
    // The landing decision itself is landingOf, shared with the preview, so
    // what the user was shown and what happens cannot differ (KAN-158).
    const judgeDrop = (
      l: NonNullable<typeof live.current>
    ):
      | {
          toIndex: number;
          dropTargetId: string | undefined;
          toWindowId: string | undefined;
          foldedBandBelowId: string | undefined;
        }
      | undefined => {
      // Computed HERE, not threaded in from a previous move's update() or
      // autoScroll() call: KAN-156 requires this hit test run while the
      // drag's own (possibly folded) layout still stands, and the drag kind
      // is unpublished before finish() reaches here in some orderings. A
      // value computed on an earlier move could describe a layout that no
      // longer exists by the time this runs.
      const { landing, target, foldedBandBelowId } = decideAsDrawn(l);
      if (landing === undefined) return undefined;
      return {
        // Window-local, in the window named beside it -- see Landing.
        toIndex: landing.index,
        toWindowId: landing.windowId,
        // The same answer the preview drew and marked -- see decide.
        dropTargetId: target,
        foldedBandBelowId,
      };
    };

    // `pressStillDown` is true for a cancel the pointer has not ended -- Esc,
    // or the list turning drag off (KAN-335) -- whose press will still be
    // released, and whose release Chrome may still turn into a click.
    // `rowsChanged` is true for a drag ended because its list's rows changed
    // (`disabled`, carry-only for an in-list drag, the held row gone): the
    // scroll from the press is not put back (KAN-832).
    const finish = (
      commit: boolean,
      pressStillDown: boolean,
      rowsChanged = false
    ) => {
      const l = live.current;
      live.current = null;
      // Only this area's own drag: every release and Esc lands here, and a
      // drop still being held must not end with them (KAN-835).
      if (l !== null) setDrag(null);
      // Redundant today and kept anyway: autoScroll already bails when
      // live.current is null, which this line has just made true, so the loop
      // would stop on its own (verified -- removing this fails nothing). It
      // stays because "the drag is over" and "the frame is cancelled" should not
      // be two facts a reader has to connect, and because one stray frame after
      // a drop is a cost nobody would think to look for.
      if (scrollFrame.current) {
        cancelAnimationFrame(scrollFrame.current);
        scrollFrame.current = 0;
      }
      if (!l) return;
      // Judged first, while the drag's layout still stands -- see judgeDrop.
      let drop: ReturnType<typeof judgeDrop>;
      let judged = false;
      try {
        drop = commit && l.started ? judgeDrop(l) : undefined;
        judged = true;
      } finally {
        // A throwing judge must not leave the markers on for the page's life.
        if (!judged && !l.adopted) {
          setDragging(false);
          setDragNewWindow(false);
          setDragNewSession(false);
        }
      }
      // KAN-379 Q3 A. Read before anything folds back: an adopted drag's onMove ends the carry.
      const keep =
        drop?.toWindowId !== undefined && isSpringOpen(drop.toWindowId)
          ? drop.toWindowId
          : undefined;
      let foldedBack = false;
      // An adopted drag's kind is the carry's, and endCarry unpublishes it
      // below, after the move -- the same order the session list's take()
      // runs in (KAN-350). So is its New window marker (KAN-361).
      tellLetGo(l);
      if (!l.adopted) {
        setDragging(false);
        setDragNewWindow(false);
        // KAN-944. A list that fits goes back to fitting: in one, scrolling
        // up can't take a kept room out of view, so it would never leave.
        if (l.fitsWithoutRoom) releaseKeptRoom(l.scroller);
        setDragNewSession(false);
        // KAN-379 Q2 A. The windows this drag opened fold back.
        foldedBack = foldBackSpringOpened();
      }
      l.heldEl?.removeAttribute('data-drag-held');
      endDwell(l);
      // Whatever was marked stops being a target the moment the drag ends --
      // committed, refused or cancelled alike (KAN-164).
      if (l.dropTarget !== undefined)
        onDropTargetChange?.(undefined, containerRef.current);
      if (l.landingWindow !== undefined)
        onLandingWindowChange?.(undefined, containerRef.current);
      // Below the threshold this was a click, not a drag, and the row's own
      // handler must run untouched.
      if (!l.started) return;

      // Armed for a real drag whether it committed, was refused, or was
      // cancelled with Esc: in every case the user was dragging, and in none
      // did they ask for the row they were holding to open.
      //
      // A cancel with the press still down is armed until that press's own
      // release, and onUp starts the 400ms from there (KAN-335): the click
      // follows the release, not the cancel, and the release can come any
      // time later.
      if (pressStillDown) clicks.armUntilRelease();
      else clicks.armForRelease();

      try {
        if (drop) {
          const rowIdsAtDrop = new Set(rows.current.keys());
          // The window is passed only by a list whose rows sit in windows. Every
          // other list is called exactly as it always was, and never learns the
          // argument exists.
          //
          // THE TWO-ARITY CALLS ARE LOAD-BEARING, not a shorter way to write the
          // same thing with the 4th argument left `undefined`:
          // dragSurvivesRerender.test.tsx:107 asserts
          // `toHaveBeenCalledWith('a', 1, undefined)`, which a trailing explicit
          // `undefined` 4th argument fails -- vitest's mock matcher checks
          // argument COUNT too. Do not collapse this to one call spread over
          // both branches.
          // What an adopted drag carries, read before the list's onMove ends
          // the carry (KAN-350).
          const carried = l.adopted ? currentCarry()?.item : undefined;
          // In this task, so the fold-back and the keep render in one commit.
          // Before onMove: the list reads the stored fold to know the window drew its rows (KAN-458 R1).
          if (keep !== undefined) keepWindowOpen?.(keep);
          const moving =
            drop.toWindowId === undefined
              ? onMove(l.rowId, drop.toIndex, drop.dropTargetId)
              : onMove(
                  l.rowId,
                  drop.toIndex,
                  drop.dropTargetId,
                  drop.toWindowId,
                  drop.foldedBandBelowId
                );

          // KAN-887. A drop into the room fills it: the new last window
          // takes its place in this commit, so the room kept at the end goes.
          if (l.landingWindow === NEW_LAST_WINDOW) releaseKeptRoom();

          // KAN-835. The rows hold where the drop put them until the list
          // draws the move, so none eases its old shift out over the new
          // order. Not a drop on the row's own place, which moves nothing and
          // eases home. One that lands later must find the layout its preview
          // was measured in: its fold is put back on (nothing has painted
          // since it came off), and a window folding back cannot be undone.
          // An adopted drop too (KAN-849): its list draws the carried row in
          // this task, where the rows that made room for it must not ease.
          const later = moving instanceof Promise;
          // KAN-822. A join into a folded band moves the row though its landing delta is 0: it holds the rows too.
          // KAN-822 (KAN-959). So does a drop that closes a room held open, wherever its slot.
          // KAN-956. And one that makes a new window, which has no slot to measure a delta to.
          if (
            l.shown !== null &&
            (l.shown.landingDelta !== 0 ||
              l.joinsFoldedBand ||
              l.roomHeldOpen ||
              makesNewWindow(l, drop.toWindowId)) &&
            !(later && foldedBack)
          ) {
            // KAN-822. The card is what the user let go: a tab takes its top, so the glide starts there.
            const heldTop = rows.current
              .get(l.rowId)
              ?.getBoundingClientRect().top;
            const toCard =
              dragKind === 'tab' &&
              l.card !== null &&
              l.cardShown &&
              heldTop !== undefined
                ? l.lastY + CARD_OFFSET_Y - heldTop
                : 0;
            const heldRoomWindowId = l.roomHeldOpen
              ? l.heldWindow?.dataset.dropWindowId
              : undefined;
            const tops = landingTops(
              containerRef.current,
              rows.current.get(l.rowId),
              heldRoomWindowId === undefined
                ? undefined
                : { windowId: heldRoomWindowId, rows: rows.current }
            );
            const s: Settle = {
              rowIds,
              rows: new Map(rows.current),
              phantomId: l.adopted ? l.rowId : null,
              drawsLater: later,
              timer: null,
              keptFold: later && FOLDING_KINDS.has(dragKind) ? l.heldEl : null,
              // A fold coming off changes the blocks' heights, a drag's own or a window it opened folding back: not a glide.
              // KAN-822 (KAN-959). A folded join has no row to glide; what its closed room moved still does.
              landing:
                FOLDING_KINDS.has(dragKind) ||
                foldedBack ||
                (l.joinsFoldedBand && !l.roomHeldOpen)
                  ? null
                  : {
                      tops: {
                        ...tops,
                        row: tops.row === null ? null : tops.row + toCard,
                      },
                      rowId: l.rowId,
                    },
            };
            if (s.keptFold !== null) {
              setDragging(true, dragKind);
              s.keptFold.setAttribute('data-drag-held', '');
            }
            settle.current = s;
            setDrag(settled(l.shown, toCard));
            if (later) {
              // Nothing moved, or it never lands: the rows ease back.
              const ease = () => {
                if (settle.current === s) endSettle(false);
              };
              moving.then((moved) => moved === null && ease(), ease);
              s.timer = setTimeout(ease, SETTLE_TIMEOUT_MS);
            }
          }

          // Follow the row you just dropped (KAN-155).
          //
          // Releasing ENDS the collapse, so the list springs back from a third of
          // its height to all of it -- and a row dropped at the bottom of the
          // folded list is then far below the fold. The user placed it
          // deliberately and cannot see where it went, which is KAN-143's
          // complaint arriving by a different route.
          //
          // On the next frame, because the reorder has to be committed and laid
          // out before there is anything to scroll to; and `block: 'nearest'`
          // so a row already on screen is left exactly where it is.
          //
          // Only on a COMMITTED drop, which is the only case with a new place to
          // show. A drag that commits nothing is the branch below.
          //
          // An ADOPTED drop (KAN-350) dragged a phantom, which the list's
          // commit has already removed by the next frame: it follows the row
          // the item landed as instead, and only if the list ended the carry
          // as committed -- a move that changed nothing has no new place.
          const dropped = !l.adopted
            ? l.rowId
            : carried !== undefined && carryEndedAs(carried) === 'committed'
              ? adoptedRowLandsAs
              : undefined;
          if (dropped !== undefined) {
            requestAnimationFrame(() => {
              // A row already held that id, so the move re-minted the item:
              // it is the one row that wasn't there (KAN-409).
              const landed =
                l.adopted && rowIdsAtDrop.has(dropped)
                  ? [...rows.current.keys()].find((id) => !rowIdsAtDrop.has(id))
                  : dropped;
              if (landed === undefined) return;
              const row = rows.current.get(landed);
              // KAN-822. At its final place, not where its landing glide is drawn now.
              if (row !== undefined) followIntoView(row);
            });
          }
        } else if (
          restoreScrollIfNoDrop &&
          l.scroller &&
          !l.adopted &&
          !rowsChanged
        ) {
          // Put the view back (KAN-157). For a window drag "nothing happened" is
          // not the same as "leave the scroll alone": the collapse already
          // clamped it, and unfolding does not give it back -- measured, five
          // windows scrolled to 300 ended at 0 with the held window off screen.
          //
          // Synchronous unless windows folded back (below), and after
          // setDragging(false) above: the kind is unpublished, so this write
          // lays out against the UNFOLDED list and its full scroll range,
          // which is the only one 300 fits in.
          //
          // KAN-379 D11. Next frame when windows folded back: their fold has not rendered yet.
          const { scroller, scrollTopAtPress } = l;
          if (foldedBack) {
            requestAnimationFrame(() => {
              scroller.scrollTop = scrollTopAtPress;
            });
          } else {
            scroller.scrollTop = scrollTopAtPress;
          }
        }
      } finally {
        // KAN-279 D12. Last, after onMove: a committed drop's consumer applies
        // the held change itself (dropOnTop) so the move lands on top of it,
        // and this then finds the queue empty. A refused or cancelled drag has
        // no consumer call, and this is what applies the change. In a
        // `finally` so a throwing onMove cannot leave the hold on, and every
        // later merge queued behind a drop that has already ended.
        //
        // An adopted drag ends its CARRY instead, which ends the hold and the
        // kind (KAN-350). A list that committed the move has already ended it
        // as committed, and this is then a no-op; anything else -- Esc,
        // pointercancel, a release refused here or a move that changed
        // nothing -- cancels the whole carry: nothing moves, and the source's
        // view is put back.
        if (l.adopted) endCarry('cancelled');
        else endDragHold();
        // Every end takes the card down (KAN-354): committed, refused,
        // cancelled, or a list turning drag off. Here, so a throwing onMove
        // cannot leave a card at the pointer with no drag behind it. A no-op
        // for a drag that showed none.
        hideDragCard(cardOwner);
      }
    };

    const onUp = () => {
      finish(true, false);
      // The release of a press whose drag was cancelled earlier (see finish).
      clicks.onPointerUp();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only a live drag consumes it; an unprevented Esc closes the popup.
      if (live.current) e.preventDefault();
      finish(false, true);
    };
    // After a pointercancel Chrome dispatches no click. A suppression still
    // waiting for this press's release eats nothing while it waits, and the
    // next press disarms it.
    const onCancel = () => finish(false, false);
    // Capture, on window -- see clickSuppressor.ts.
    const onClickCapture = (e: MouseEvent) => clicks.onClickCapture(e);
    const onPointerDownCapture = () => clicks.onPointerDownCapture();

    // KAN-350. The carry an adopted drag belongs to ended some other way --
    // the carried item was taken away (⌘Z, a delete), or a saved search
    // started. The drag goes with it, and commits nothing. The carry's end has
    // already released the hold and the kind; the press is still down, so
    // its click is eaten when it is released, as after Esc.
    const unsubscribeCarry = subscribeCarry(() => {
      const l = live.current;
      if (l?.adopted && currentCarry()?.owner !== 'area') {
        letGo(l);
        clicks.armUntilRelease();
      }
    });

    window.addEventListener('pointermove', onMoveEvent);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClickCapture, true);
    window.addEventListener('pointerdown', onPointerDownCapture, true);

    // A list that turns drag off while a row is held cancels that drag, and
    // through Esc's own finish, not a copy of it (KAN-335, O14c).
    // `begin` alone only stops the NEXT drag: Open now turns drag off when a
    // search starts, a search can start with a row held (Shift+Tab back to the
    // field), and the release then committed a move worked out from rows the
    // search had hidden. finish touches the held row only to remove its
    // marker, which is safe on an element the search has unmounted. A press
    // still under the threshold is dropped the same way, so it cannot go on
    // to start a drag the list has turned off.
    if (disabled && live.current) finish(false, true, true);
    // KAN-393. Nor can a drag outlive its row: a keyboard switch of session keeps this area mounted, with other rows.
    if (live.current !== null && !rowIds.includes(live.current.rowId)) {
      finish(false, true, true);
    }
    // P2. A list turned carry-only (Open now's search starting) ends an in-list drag; a carry-only drag has already handed off.
    if (carryOnly && live.current?.started === true) finish(false, true, true);

    return () => {
      unsubscribeCarry();
      window.removeEventListener('pointermove', onMoveEvent);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClickCapture, true);
      window.removeEventListener('pointerdown', onPointerDownCapture, true);
      // NOT setDragging(false) -- see the unmount effect below (KAN-159). This
      // cleanup runs on every change to the deps as well as on unmount, and a
      // drag in flight must survive the listeners being re-bound.
    };
  }, [
    rowIds,
    onMove,
    resolveDrop,
    onDropTargetChange,
    fixedRowSelector,
    landsBesideFixedRow,
    fixedRowsRemovedBy,
    gapChangesBy,
    dragKind,
    dropsAcrossWindows,
    restoreScrollIfNoDrop,
    landingRange,
    acceptsWindow,
    carryOut,
    adoptRowId,
    adoptedRowLandsAs,
    onLandingWindowChange,
    offersNewWindow,
    adoptedHeaderLanding,
    liveNewWindowLandings,
    onHeldChange,
    keepWindowOpen,
    clampDropToEnds,
    clicks,
    cardOwner,
    disabled,
    handsOffOutside,
    carryOnly,
    endSettle,
  ]);

  // The list's latest onLandingWindowChange, for the unmount below, which
  // must not re-run -- and end a live drag -- whenever the callback changes.
  const landingWindowChange = useRef(onLandingWindowChange);
  useEffect(() => {
    landingWindowChange.current = onLandingWindowChange;
  }, [onLandingWindowChange]);
  // KAN-949. As above, for the unmount's word that the held row was let go.
  const heldChange = useRef(onHeldChange);
  useEffect(() => {
    heldChange.current = onHeldChange;
  }, [onHeldChange]);

  // A drag interrupted by UNMOUNT must not leave the document stuck in a drag.
  //
  // Its own effect with no deps that change, so it runs on unmount and nothing
  // else (KAN-159). This used to live in the listener effect's cleanup above,
  // which React also runs whenever rowIds, onMove or the rest change identity
  // -- and a store update that rebuilds the session data (a sync landing)
  // changes them for every list at once. Measured in the popup: the flag
  // vanished mid-drag with the row still held, the windows unfolded under the
  // pointer, and the drag carried on against rects measured in the folded
  // layout.
  //
  // And only when THIS area owns a started drag. The flag is document-wide,
  // so clearing it unconditionally let a tab list unmounting -- its window
  // deleted, say -- end a window drag somewhere else.
  useEffect(() => {
    // The area's own container, read while it is mounted: by the time this
    // cleanup runs, React has already detached the ref.
    const container = containerRef.current;
    return () => {
      const l = live.current;
      live.current = null;
      if (scrollFrame.current) {
        cancelAnimationFrame(scrollFrame.current);
        scrollFrame.current = 0;
      }
      // Nor does finish's unlighting: a New window target this drag lit is
      // left lit. The header's is outside this list and outlives it (a sync
      // taking the shown session away mid-drag), and would show lit for the
      // next carry while the pointer is somewhere else.
      if (l?.landingWindow !== undefined) {
        landingWindowChange.current?.(undefined, container);
      }
      if (l?.toldHeld === true) heldChange.current?.(undefined);
      if (l) endDwell(l);
      if (l?.adopted) {
        // The hold and the kind are the carry's: ending it ends both, and
        // nothing moved (KAN-350).
        endCarry('cancelled');
      } else if (l?.started) {
        setDragging(false);
        setDragNewWindow(false);
        setDragNewSession(false);
        foldBackSpringOpened();
        // KAN-279 D12. finish() never runs on this path, so the hold it would
        // have ended is ended here -- or every later merge would wait for a
        // drop that can no longer happen.
        endDragHold();
      }
      // Nor does finish's card hiding (KAN-354): the layer outlives this
      // area, and would go on drawing the card with no drag behind it. A
      // no-op unless this area showed it.
      hideDragCard(cardOwner);
      // A drop still landing (KAN-835): its timer would set state on nothing,
      // and its fold would stay on.
      const s = settle.current;
      settle.current = null;
      if (s !== null) {
        if (s.timer !== null) clearTimeout(s.timer);
        endFold(s);
      }
    };
    // cardOwner never changes (it is state that is never set), so this still
    // runs on unmount and nothing else.
  }, [cardOwner]);

  // The card goes up in the commit that hides the row it stands for
  // (KAN-359), so the two arrive in one frame: a store update made in a
  // layout effect is rendered before the browser paints.
  //
  // It used to go up in activate(), on the pointermove itself, and two frames
  // drew both the card and the row (measured: 12 of 12 pick-ups, tab, group
  // and window). The two reach the screen on different lanes. CarryLayer
  // reads the card through useSyncExternalStore, which renders on the sync
  // lane, in a microtask, inside the same frame. The row is hidden by
  // setDrag, which a native pointermove schedules on the continuous lane, as
  // a later task -- after that frame has painted. Until this commit the
  // pick-up looks as a drag with no card does: the row drawn in its place
  // (a tab's lifted by App.css), and nothing at the pointer.
  //
  // Only for the drag that is still live (`live.current`), so a drag that
  // ended, or was handed to the carry, before this commit never shows a
  // card: Esc, a release, the area turning drag off, and a hand-off all
  // clear `live.current` before they return. Once per drag (`cardShown`):
  // every move re-renders with a new state, and from here the card is only
  // moved. At the pointer as it is NOW, which may be some moves past the one
  // that started the drag.
  useLayoutEffect(() => {
    const l = live.current;
    if (drag === null || !drag.heldShownAsCard) return;
    if (l === null || l.card === null || l.cardShown) return;
    l.cardShown = true;
    showDragCard(cardOwner, l.card, l.lastX, l.lastY);
  }, [drag, cardOwner]);

  // KAN-379. In the commit that draws the opened window, before it paints.
  useLayoutEffect(() => {
    remeasure.current?.(springOpened);
  }, [springOpened]);

  // KAN-835. Every commit while a drop is held, before it paints: the list
  // drew the move, so the hold ends; or it was committed in the drop's own
  // task and drew nothing, so nothing will come and the rows ease back.
  useLayoutEffect(() => {
    const s = settle.current;
    if (s === null) return;
    if (redrawn(s, rowIds, rows.current)) endSettle(true);
    else if (!s.drawsLater) endSettle(false);
  });

  // KAN-835. The commit that ended a hold on a drawn move: every row is now at
  // its new place, so whatever its old shift started easing out is finished
  // before it paints -- the title rows' own transitions included.
  useLayoutEffect(() => {
    if (drag !== null || !landed.current) return;
    landed.current = false;
    settleSlides(containerRef.current);
    // KAN-836, KAN-822. Then the landing glides: the blocks a closed source room moved, and the dropped row from its card.
    const from = landedFrom.current;
    landedFrom.current = null;
    if (from !== null)
      slideLanding(
        containerRef.current,
        from.tops,
        rows.current.get(from.rowId),
        rows.current
      );
  }, [drag]);

  // Known to every footprint's climb as a box holding a list's rows -- see
  // footprintOf. The element is the same for the life of the area.
  useEffect(() => {
    markRowContainer(containerRef.current);
  }, []);

  const ctx = useMemo<Ctx>(
    () => ({ register, begin, drag, adoptRowId, disabled }),
    [register, begin, drag, adoptRowId, disabled]
  );

  const scopes = useMemo<DragScopes>(
    () => ({
      nearest: ctx,
      byScope:
        scope === undefined
          ? (parent?.byScope ?? {})
          : { ...parent?.byScope, [scope]: ctx },
    }),
    [ctx, parent, scope]
  );

  return (
    <div
      ref={containerRef}
      css={
        handleSelector && !disabled
          ? handleCursorStyle(handleSelector)
          : undefined
      }
    >
      <DragContext.Provider value={scopes}>{children}</DragContext.Provider>
    </div>
  );
};

// KAN-639. A handle shows the drag it starts: the hand, closed while pressed.
// Only while this area can start one, and not in a <button> or a row marked
// data-click-goes, whose click goes somewhere (Open now's Go to window, KAN-797's
// group row). Children with their own cursor keep it.
const handleCursorStyle = (handleSelector: string) => css`
  & ${handleSelector}:not(button *):not([data-click-goes]) {
    cursor: grab;
  }
  & ${handleSelector}:not(button *):not([data-click-goes]):active {
    cursor: grabbing;
  }
`;

// KAN-350. A phantom row's content is invisible and takes no pointer; its
// box, and so its footprint, is untouched. Everything but the two slots: the
// landing slot is the phantom's child, and it is what shows where a release
// lands, exactly as in a reorder; the resting slot (PhantomRestingSlot) is
// where one would start. Taking no hits, it leaves the rows under the pointer
// to be hovered, so src/App.css takes the pointer off them too (KAN-363).
const PHANTOM_STYLE = css`
  pointer-events: none;
  & > :not([data-drag-landing-slot]):not([data-phantom-resting-slot]) {
    opacity: 0;
  }
`;

// KAN-354 C1 A. A held row shown by the card at the pointer: its content is
// invisible, its box -- and so its room, its translate, and every number the
// engine reads from it -- untouched. Everything but the slots it draws: the
// landing slot, which shows where a release lands, and the outline of the
// room a cross-window drag leaves (`data-drag-source-room`). Both set their
// opacity inline, which outranks this rule anyway: the exclusions say what is
// meant, and nothing depends on them (measured: removing them fails no unit
// test and no e2e).
//
// OPACITY ONLY. No `pointer-events`, no `inert` and no `visibility`, which
// the phantom above uses: the click Chrome synthesizes for the release is
// aimed at the held row, because it tracks the pointer, and the click rules
// depend on it landing there (KAN-177, clickSuppressor.ts). A held row that
// took no hits would send that click to whatever row is underneath.
const HELD_AS_CARD_STYLE = css`
  & > :not([data-drag-landing-slot]):not([data-drag-source-room]) {
    opacity: 0;
  }
`;

// KAN-350 V3 A. Where a drop on a phantom row starts, shown at the phantom's
// own place while it is NOT held: the pointer is outside the pane, and the
// list draws the slot a drop would begin with. Its box is the phantom's, so
// nothing moves when the pointer comes in and adopts it -- the landing slot
// then takes over at the same place, at the same strength (see the phantom
// rule on the landing slot's opacity).
//
// A list opts in by rendering this as a direct child of the phantom's
// DraggableRow. The landing slot's look, its corners included (SLOT_RADIUS).
export const PhantomRestingSlot: React.FC = () => (
  <div
    aria-hidden="true"
    data-phantom-resting-slot=""
    css={css`
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      pointer-events: none;
      /* Longhands: a shorthand holding var() is not split until it is
         computed, and the style and width are the slot's look. */
      border-width: 1.5px;
      border-style: dashed;
      border-color: var(--drag-landing-slot, currentColor);
      border-radius: ${SLOT_RADIUS};
      corner-shape: ${CORNER_SHAPE};
      opacity: ${SLOT_OPACITY};
      /* Held, the row's own landing slot is drawn instead. */
      [data-drag-held] > & {
        display: none;
      }
    `}
  />
);

// A row no longer needs to know WHERE it is (KAN-166). It used to take its own
// index and re-derive its shift from the drag's index range; the area now works
// the whole preview out once and reports each element's shift by id, so the
// index was a second copy of the list's order living on every row.
export const DraggableRow: React.FC<DraggableRowProps> = ({
  rowId,
  scope,
  liftedByRow = false,
  children,
}) => {
  const scopes = useContext(DragContext);
  // A name no enclosing list declared resolves to nothing, and the row is
  // inert. Falling back to the nearest list would drag it in a list that does
  // not contain it.
  const ctx =
    (scope === undefined ? scopes?.nearest : scopes?.byScope[scope]) ?? null;
  const drag = ctx?.drag ?? null;
  const isMac = useMacKeys();

  const held = drag?.rowId === rowId;
  // The row a carried item is drawn as while it can land here (KAN-350):
  // there, and measured, but never seen and never hit. The card at the
  // pointer is what the user sees of it, and the landing slot where it
  // will go -- so only the row's own content is hidden, not the slot, and
  // it casts no lift shadow.
  const phantom = ctx !== null && ctx.adoptRowId === rowId;
  // Held, and shown by a card at the pointer instead of by itself (KAN-354):
  // a saved list's drag, or an adopted phantom. Invisible in its own room,
  // with no lift shadow; the session list and Open now never are.
  const shownAsCard = held && drag.heldShownAsCard;
  // The held row tracks the pointer; every other row is told where to be by the
  // area, which works it out once for the whole list (KAN-166). This used to
  // re-derive it from an index range here, and a group's frame re-derived it a
  // third time -- three copies of one rule, which is how they came to disagree.
  // The held row tracks the POINTER, and its own window's block may have been
  // translated to make room elsewhere (KAN-184) -- so it gives that back, or it
  // rides along and drifts a whole row off the cursor.
  const translate = !drag
    ? 0
    : held
      ? drag.offset - drag.heldWindowShift
      : (drag.shifts[rowId] ?? 0);

  return (
    <div
      // The area's own handle for this row, and the only stable way to address
      // a draggable node from a test or the devtools -- the node is otherwise
      // an unmarked wrapper div.
      data-drag-row-id={rowId}
      data-carry-phantom={phantom ? '' : undefined}
      // What src/App.css keys on to leave such a row without the held tab's
      // `!important` lift shadow and KAN-164 stripe (KAN-355), which drew
      // the invisible phantom as an empty shadowed box.
      data-held-as-card={shownAsCard ? '' : undefined}
      // A held phantom keeps the phantom's rule, which hides the same
      // content and also takes no hits: it was never the row under a press.
      css={
        phantom ? PHANTOM_STYLE : shownAsCard ? HELD_AS_CARD_STYLE : undefined
      }
      ref={(el) => {
        ctx?.register(rowId, el);
        // Nor reached by the keyboard or read out: its content is a stored
        // row's controls, drawn only to be measured. `inert` is a property
        // here because this React does not know the attribute.
        if (el && el.inert !== phantom) el.inert = phantom;
      }}
      onPointerDown={(e) => {
        // Left button only. Which PART of the row may start a drag is the
        // area's rule, not this component's, so the press is reported with its
        // target and the area decides.
        // KAN-708. A Mac Ctrl press is a right-click.
        if (e.button !== 0 || (isMac && e.ctrlKey)) return;
        ctx?.begin(rowId, e.clientX, e.clientY, e.target);
      }}
      style={{
        transform: translate ? `translateY(${translate}px)` : undefined,
        // The held row must track the pointer exactly; only the rows moving
        // aside are animated.
        transition:
          held || drag?.newlyMeasured.has(rowId)
            ? 'none'
            : `transform ${DURATION.MOVE} ease`,
        // The lift, for a row that is drawn lifted. One shown by a card has
        // nothing to lift (KAN-354).
        boxShadow:
          held && !drag.heldShownAsCard && !drag.settling && !liftedByRow
            ? '0 2px 8px rgba(0,0,0,0.35)'
            : undefined,
        zIndex: held ? 1 : undefined,
        position: 'relative',
        // A press on the wrapper only starts a drag; clickable children set their own.
        cursor: 'default',
      }}
    >
      {/* KAN-166. The slot this row will land in.
          A child of the held row that counter-transforms out of the wrapper's
          own translate and on to the landing offset, which pins it to the gap
          that has opened -- without touching the transform channel this node
          owns, and without any other component learning about the drag.
          The landing slot is real empty space, so nothing can sit on top of it;
          a marker at the ORIGIN cannot say that, because the row behind the
          held one steps straight into that slot.

          The colour is a root variable the theme publishes (useDocumentTheme,
          KAN-234), so this file still has no dependency on the theme it
          otherwise has no use for. It used to be currentColor, on the belief
          that inherited the theme's text colour; measured, it was #000000 in
          all five themes -- nothing above a row sets `color` -- and at 30%
          that was 1.17:1 on the dark pages. The fallback is currentColor
          still, for a host that has not published the variable. */}
      {held && drag.landingSlotShown && (
        <div
          aria-hidden="true"
          data-drag-landing-slot=""
          style={{
            position: 'absolute',
            // LONGHANDS, never the `inset` shorthand (KAN-183). React diffs
            // style objects property by property: with `inset` here and a
            // `bottom` override below, switching back to the box left `bottom`
            // removed rather than restored -- the slot collapsed to its
            // borders, 2px, and STAYED that way for the rest of the drag.
            // Measured: `top: 0px; right: 0px; left: 0px` and no bottom at
            // all. Both branches must write the same property names.
            top: 0,
            // Across: the box of the row it lands as (KAN-364), which is not
            // the held row's once the landing crosses a band's edge.
            left: drag.landingInset.left,
            right: drag.landingInset.right,
            bottom: 0,
            // The landing is measured in the pre-drag layout, and the two ends
            // of that measurement now sit in blocks that may have moved apart
            // (KAN-184): the slot is drawn inside the HELD row's block, while
            // the distance it carries points into the LANDING's. The difference
            // is what neither end knows on its own.
            transform: `translateY(${
              drag.landingDelta -
              translate +
              drag.landingWindowShift -
              drag.heldWindowShift
            }px)`,
            pointerEvents: 'none',
            border: '1.5px dashed var(--drag-landing-slot, currentColor)',
            borderRadius: SLOT_RADIUS,
            cornerShape: CORNER_SHAPE,
            // As visible as it is DISTINGUISHABLE from the row being dragged.
            //
            // The held row tracks the pointer continuously while the slot jumps
            // between discrete positions, so the two pass close to each other
            // every time the landing index changes -- and drawn at full
            // strength there, the slot reads as an outline around the dragged
            // row rather than as the gap it will drop into.
            //
            // Faded rather than hidden past a threshold: the separation does
            // not ease through zero, it JUMPS at each index change (measured,
            // -64px straight to -10px), so any cutoff blinks. Scaling by the
            // row's own footprint keeps it continuous and needs no number of
            // its own -- one row's worth of travel is exactly the distance at
            // which the two boxes stop overlapping.
            //
            // Not for a row shown by a card (KAN-354), a phantom included
            // (KAN-350 V3 A): the row is invisible, so there is no outline to
            // tell apart. At pick-up the slot IS the row's own place, at
            // distance 0, so the fade would hide it exactly when it says "it
            // goes back here"; and for a phantom, a slot fading out as the
            // pointer comes in over the resting slot would undo "nothing
            // moves on entry".
            opacity: drag.heldShownAsCard
              ? SLOT_OPACITY
              : SLOT_OPACITY *
                Math.min(
                  1,
                  drag.footprint > 0
                    ? Math.abs(drag.landingDelta - translate) / drag.footprint
                    : 1
                ),
          }}
        />
      )}
      {/* KAN-354 C3 A. The room this row leaves in its own window, while it
          is held over another: one row, at the bottom of that window -- see
          DragState.sourceRoomDelta.

          Placed like the landing slot: a child of the held row, its own box,
          counter-transformed out of the row's translate and on to the
          room's distance from the row's place. NO WINDOW-SHIFT TERM, unlike
          the slot's: the slot points into the LANDING's block, which may
          have moved apart from the held row's, but the room is in the held
          row's own block, and whatever that block has moved by (upward,
          the source is pushed down a row, KAN-184) the row and the room
          have moved by together. */}
      {held && drag.sourceRoomDelta !== null && (
        <div
          aria-hidden="true"
          data-drag-source-room=""
          style={{
            position: 'absolute',
            // Longhands, like the landing slot's (KAN-183).
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            transform: `translateY(${drag.sourceRoomDelta - translate}px)`,
            pointerEvents: 'none',
            borderWidth: '1.5px',
            borderStyle: 'dotted',
            borderColor: 'var(--drag-landing-slot, currentColor)',
            borderRadius: SLOT_RADIUS,
            cornerShape: CORNER_SHAPE,
            opacity: SOURCE_ROOM_OPACITY,
          }}
        />
      )}
      {children}
    </div>
  );
};
