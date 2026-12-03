import { DURATION, EASE } from '../../styles/scale';
import { lastInputWasKey } from '../../utils/functions/lastInput';
import { LANDING_SLIDE } from '../home/rightpane/rowDrag/landingSlides';

// KAN-984 (picks fold B, delete C). A fold or a delete changes a list's
// layout in one commit; this draws the change as motion. Call it just before
// the dispatch: it measures the pane, waits for the commit that changes it,
// and then, before that commit paints:
// - every row, band and window block that moved glides from where it was
//   (the drop glides' own animation, so a drag starting mid-glide finishes
//   it first: settleSlides);
// - what left fades out where it stood, as a copy no code can find, cut off
//   by the rows gliding up over its place; a group or window goes up under
//   the row above instead, and comes back out from under it (KAN-998);
// - what arrived fades in, uncovered as the rows below glide down;
// - a group's colour strip keeps its old length and moves its end with the
//   rows below, instead of jumping to its new length;
// - the scroll range is the landed one from the first frame (KAN-985): what
//   glides or fades past the end would otherwise stretch it;
// - in a reorder, a tab row drawn anew in another place (Ungroup, End split)
//   glides from its old box, up or down and sideways, and the split marks
//   that went fade out where they were, those that came fade in (KAN-996);
// - the rows asked for light up, and fade back (KAN-996, Remove duplicates).
// From the keyboard, under Reduce motion, or with no Web Animations (jsdom),
// nothing moves.

// 'arrive': a new session's row (KAN-988), timed as Undo of a delete draws one.
// 'depart': an arrival taken back (KAN-993): what left goes up the way it came.
// 'reorder': rows that only changed places (KAN-994); a long way takes FOLD's time.
export type GlideKind = 'fold' | 'delete' | 'arrive' | 'depart' | 'reorder';

// Who made the change: a press here, another page or device (KAN-991), or an
// undo or redo. Only a press here is instant from the keyboard: his rule
// (KAN-996) is that every undo and redo plays its motion, ⌘Z and ⌘⇧Z too.
// 'a drag': a key changed what a pointer drag shows (KAN-1062's Option/Ctrl), so it moves as the drag does.
export type ChangeSource =
  'this page' | 'elsewhere' | 'undo or redo' | 'a drag';

const TIMING: Record<GlideKind, { out: number; in: number; inDelay: number }> =
  {
    fold: { out: 120, in: 160, inDelay: 40 },
    delete: { out: 150, in: 150, inDelay: 50 },
    arrive: { out: 150, in: 150, inDelay: 50 },
    depart: { out: 150, in: 150, inDelay: 50 },
    reorder: { out: 150, in: 150, inDelay: 50 },
  };
const GLIDE_MS = parseInt(DURATION.MOVE, 10);
// KAN-994 (his pick 2-B). A reorder moving a row further than this takes FOLD's time: big moves get more.
const LONG_MOVE_PX = 200;
const LONG_MOVE_MS = parseInt(DURATION.FOLD, 10);

// What moves: a window block, a group band, a saved row (sessions too), a live tab row, a Recently deleted row, a line in Edit copied links (KAN-1057).
const GLIDERS =
  '[data-drop-window-id], [data-band-id], [data-drag-row-id], [data-open-tab-id], [data-deleted-session-id], [data-copy-edit-row]';
const STRIP = '[data-group-color-strip]';
// KAN-998 (his pick C). A deleted group or window is taller than a row: a fade
// the rows below cut off as they come up cuts its text mid-line, so it tucks
// under the row above instead.
const GROUP_OR_WINDOW = '[data-band-id], [data-drop-window-id]';
const isGroupOrWindow = (el: Element): boolean =>
  el.matches(GROUP_OR_WINDOW) || el.querySelector(GROUP_OR_WINDOW) !== null;
// A tab row, saved or live: found again by its tab, wherever it is drawn.
const TAB_ROW = '[data-saved-tab-row], [data-open-tab-id]';
const MARK = '[data-split]';
const tabKeyOf = (el: Element): string | null => {
  const saved = el.getAttribute('data-saved-tab-row');
  if (saved !== null) return `saved:${saved}`;
  const open = el.getAttribute('data-open-tab-id');
  return open === null ? null : `open:${open}`;
};
// KAN-996 (pick G). A light-up: 100 ms in, 200 ms held, 500 ms out, in --row-light.
const LIGHT_MS = 800;
const ROW_LIGHT = 'row-light';
// An intent no commit answers (a refused delete) is dropped after this.
const WAIT_MS = 1500;

// The fade-ins and strip moves; the glides use LANDING_SLIDE.
export const LAYOUT_GLIDE = 'layout-glide';

interface Box {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom, left: r.left, width: r.width };
};

// Whether any of top..bottom is in the window: a fade nobody can see is not drawn.
const inView = (top: number, bottom: number): boolean =>
  bottom > 0 && top < window.innerHeight;

/**
 * Each element's own glide: how far it was moved, less what the nearest
 * gliding element around it already carries it. `moved` is old top minus new
 * top; only moves of a pixel or more glide.
 */
export function ownShifts<T>(
  moved: ReadonlyMap<T, number>,
  parentOf: (el: T) => T | null
): Map<T, number> {
  const own = new Map<T, number>();
  const carried = (el: T): number => {
    for (let p = parentOf(el); p !== null; p = parentOf(p)) {
      const by = moved.get(p);
      if (by !== undefined && Math.abs(by) >= 1) return by;
    }
    return 0;
  };
  moved.forEach((by, el) => {
    if (Math.abs(by) < 1) return;
    const shift = by - carried(el);
    if (Math.abs(shift) >= 1) own.set(el, shift);
  });
  return own;
}

/**
 * The clip that keeps a region [top, bottom] clear of a line moving from
 * `lineFrom` to `lineTo` over the glide: only the part above the line shows.
 * Keyframe offsets are the glide's eased progress, so the edge tracks the
 * gliding rows exactly. Null when the line never crosses the region.
 */
export function clipAboveLine(
  top: number,
  bottom: number,
  lineFrom: number,
  lineTo: number
): Keyframe[] | null {
  const height = bottom - top;
  const hidden = (line: number) => Math.min(height, Math.max(0, bottom - line));
  const travel = lineTo - lineFrom;
  if (height <= 0 || Math.abs(travel) < 1) return null;
  if (hidden(lineFrom) === 0 && hidden(lineTo) === 0) return null;
  // Where the line meets the region's bottom and top, as progress.
  const at = (y: number) => Math.min(1, Math.max(0, (y - lineFrom) / travel));
  const stops = [0, at(bottom), at(top), 1].sort((a, b) => a - b);
  const frames: Keyframe[] = [];
  for (const offset of stops) {
    if (frames.length > 0 && frames[frames.length - 1].offset === offset)
      continue;
    const line = lineFrom + travel * offset;
    frames.push({ offset, clipPath: `inset(0 0 ${hidden(line)}px 0)` });
  }
  return frames;
}

// EASE.OUT's control points: cubic-bezier(x1, y1, x2, y2).
const OUT = EASE.OUT.match(/[\d.]+/g)?.map(Number) ?? [0.23, 1, 0.32, 1];
const bezier = (a: number, b: number, t: number) =>
  3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;

/**
 * When, as a share of the glide's time, a line moving from `lineFrom` to
 * `lineTo` on EASE.OUT has passed `y`, counting it passed at 90% of the way
 * (an ease-out spends its last tenth crawling). 0 when it starts past.
 */
export function uncoveredAt(
  y: number,
  lineFrom: number,
  lineTo: number
): number {
  const travel = lineTo - lineFrom;
  if (Math.abs(travel) < 1) return 0;
  const share = Math.min(0.9, Math.max(0, (y - lineFrom) / travel));
  if (share === 0) return 0;
  // Along the curve's own parameter, both progress and time only grow.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (bezier(OUT[1], OUT[3], mid) < share) lo = mid;
    else hi = mid;
  }
  return bezier(OUT[0], OUT[2], hi);
}

// Hooks code and specs find things by. A copy carries none of them.
const isHook = (name: string) =>
  name === 'id' ||
  name === 'role' ||
  name === 'tabindex' ||
  name.startsWith('aria-') ||
  name === 'data-drop-window-id' ||
  name === 'data-band-id' ||
  name === 'data-drag-row-id' ||
  name === 'data-open-tab-id' ||
  name === 'data-deleted-session-id' ||
  name === 'data-copy-edit-row' ||
  name === 'data-saved-tab-row' ||
  name === 'data-window-tabs' ||
  name === 'data-group-color-strip' ||
  name.startsWith('data-drag') ||
  name.startsWith('data-tour') ||
  name === 'data-testid';

function stripHooks(root: Element): void {
  for (const node of [root, ...root.querySelectorAll('*')]) {
    for (const { name } of [...node.attributes]) {
      if (isHook(name)) node.removeAttribute(name);
    }
  }
}

const copies = new Set<HTMLElement>();
// Each prepared glide still waiting for its commit, with the panes it measured.
const pending = new Map<() => void, readonly Element[]>();
// KAN-1011. The glides moving `el` now, and whether one still waits for a
// commit in a pane that holds it: its rows are not yet where they will rest.
export function glidesAt(el: Element): {
  pending: boolean;
  running: Animation[];
} {
  return {
    pending: [...pending.values()].some((roots) =>
      roots.some((root) => root.contains(el))
    ),
    running:
      typeof el.getAnimations === 'function'
        ? el
            .getAnimations({ subtree: true })
            .filter((a) => a.id === LAYOUT_GLIDE || a.id === LANDING_SLIDE)
        : [],
  };
}
// Each held scroll content and its own inline overflow and position, put back when the glide ends.
const held = new Map<
  HTMLElement,
  { overflow: string; margin: string; position: string }
>();
// The newest glide drawn in each pane: only it lets that pane's held range go.
const holdIds = new WeakMap<Element, number>();
let holdCount = 0;

function releaseScrollRangeIn(root: Element): void {
  held.forEach(({ overflow, margin, position }, content) => {
    if (!root.contains(content)) return;
    content.style.overflow = overflow;
    content.style.overflowClipMargin = margin;
    content.style.position = position;
    held.delete(content);
  });
}

// The scroll areas holding `els` that have a single child: the list they scroll.
function scrolledContents(root: Element, els: Iterable<Element>): Element[] {
  const scrollers: Element[] = [];
  for (const el of els) {
    if (scrollers.some((sc) => sc.contains(el))) continue;
    for (let up = el.parentElement; up !== null; up = up.parentElement) {
      const o = getComputedStyle(up).overflowY;
      if (o === 'auto' || o === 'scroll') {
        scrollers.push(up);
        break;
      }
      if (up === root) break;
    }
  }
  return scrollers.flatMap((sc) =>
    sc.childElementCount === 1 && sc.firstElementChild !== null
      ? [sc.firstElementChild]
      : []
  );
}

/** Ends every glide, fade and copy now: a drag measures the list at rest. */
export function cutLayoutGlides(): void {
  [...pending.keys()].forEach((stop) => stop());
  cutGlidesIn(null);
}

/** As cutLayoutGlides, inside `root` only: a drag settles its own list, never another pane's glide (KAN-994). */
export function cutLayoutGlidesIn(root: Element): void {
  pending.forEach((roots, stop) => {
    if (roots.some((r) => r.contains(root) || root.contains(r))) stop();
  });
  cutGlidesIn(root);
}

// Ends the fades, copies and held scroll ranges inside `root`, or everywhere.
function cutGlidesIn(root: Element | null): void {
  const inside = (el: Element) => root === null || root.contains(el);
  held.forEach(({ overflow, margin, position }, content) => {
    if (!inside(content)) return;
    content.style.overflow = overflow;
    content.style.overflowClipMargin = margin;
    content.style.position = position;
    held.delete(content);
  });
  for (const copy of [...copies]) {
    if (!inside(copy)) continue;
    copy.remove();
    copies.delete(copy);
  }
  const animations =
    root === null
      ? (globalThis.document?.getAnimations?.() ?? [])
      : root.getAnimations({ subtree: true });
  for (const a of animations) {
    if (a.id === LAYOUT_GLIDE) a.cancel();
  }
}

interface Snapshot {
  boxes: Map<Element, Box>;
  strips: Map<Element, number>;
  // Each tab row by its tab, and each split mark by its row's tab.
  rows: Map<string, { el: Element; box: Box }>;
  marks: Map<string, { el: Element; rect: DOMRect; color: string }>;
  // KAN-1013. Each scrolled list's scroll, by its scroller.
  scrolls: Map<Element, number>;
}

function snapshot(root: Element): Snapshot {
  const boxes = new Map<Element, Box>();
  root.querySelectorAll(GLIDERS).forEach((el) => boxes.set(el, boxOf(el)));
  const strips = new Map<Element, number>();
  root
    .querySelectorAll(STRIP)
    .forEach((el) => strips.set(el, el.getBoundingClientRect().height));
  const rows = new Map<string, { el: Element; box: Box }>();
  root.querySelectorAll(TAB_ROW).forEach((el) => {
    const key = tabKeyOf(el);
    if (key !== null) rows.set(key, { el, box: boxOf(el) });
  });
  const marks = new Map<
    string,
    { el: Element; rect: DOMRect; color: string }
  >();
  root.querySelectorAll(MARK).forEach((el) => {
    const row = el.closest(TAB_ROW);
    const key = row === null ? null : tabKeyOf(row);
    if (key !== null)
      marks.set(key, {
        el,
        rect: el.getBoundingClientRect(),
        color: getComputedStyle(el).color,
      });
  });
  const scrolls = new Map<Element, number>();
  scrolledContents(root, boxes.keys()).forEach((content) => {
    const sc = content.parentElement;
    if (sc !== null) scrolls.set(sc, sc.scrollTop);
  });
  return { boxes, strips, rows, marks, scrolls };
}

// The split marks there now, by their row's tab.
function marksNow(root: Element): Map<string, Element> {
  const now = new Map<string, Element>();
  root.querySelectorAll(MARK).forEach((el) => {
    const row = el.closest(TAB_ROW);
    const key = row === null ? null : tabKeyOf(row);
    if (key !== null) now.set(key, el);
  });
  return now;
}

const wantsStillness = (source: ChangeSource): boolean =>
  (source === 'this page' && lastInputWasKey()) ||
  typeof Element.prototype.animate !== 'function' ||
  (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

/** Every pane named `name` ([data-pane]): the popup and the tab view each draw their own. None without a document. */
export const panes = (name: 'detail' | 'sessions' | 'open-now'): Element[] =>
  typeof document === 'undefined'
    ? []
    : [...document.querySelectorAll(`[data-pane="${name}"]`)];

export interface GlideOptions {
  // Another pane's part of the same change (KAN-994): a glide already waiting for that commit is kept rather than dropped.
  alongside?: boolean;
  // KAN-996 (pick G). Tab rows to light up once the change lands, by tab id: the copies Remove duplicates kept.
  light?: readonly string[];
  // KAN-996. Light up every tab row that came back: the copies an undone Remove duplicates returns.
  lightReturns?: boolean;
}

/** Measures `roots` now and draws the next commit that changes them as a glide. */
export function prepareLayoutGlide(
  roots: readonly Element[],
  kind: GlideKind,
  source: ChangeSource = 'this page',
  options: GlideOptions = {}
): void {
  const { alongside = false } = options;
  // A newer press wins; what is still moving keeps moving until its commit (step 0 below).
  if (!alongside) [...pending.keys()].forEach((stop) => stop());
  const live = roots.filter((r) => r.isConnected);
  if (live.length === 0 || wantsStillness(source)) return;
  const watches = live.map((root) => {
    const before = snapshot(root);
    const removed: { node: Element; parent: Node; next: Node | null }[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        record.removedNodes.forEach((node) => {
          if (node instanceof Element)
            removed.push({
              node,
              parent: record.target,
              next: record.nextSibling,
            });
        });
      }
      if (!changed(root, before)) return;
      stop();
      if (swapped(root, before)) return;
      draw(root, before, removed, kind, options);
    });
    observer.observe(root, { childList: true, subtree: true });
    return observer;
  });
  const timer = window.setTimeout(() => stop(), WAIT_MS);
  const stop = () => {
    watches.forEach((o) => o.disconnect());
    window.clearTimeout(timer);
    pending.delete(stop);
  };
  pending.set(stop, live);
}

// Whether the commit moved, removed or added anything that glides.
// KAN-994 (his demo). Whether the pane now shows something else altogether
// (another session picked, or an undo putting another back on screen):
// nothing that was there is left and new rows are. That is a swap, drawn at
// once, never as this glide's arrivals and leavings.
function swapped(root: Element, before: Snapshot): boolean {
  if (before.boxes.size === 0) return false;
  // The New window drop target stays from session to session: it is no row.
  const row = (el: Element) => !el.matches('[data-new-window-target]');
  for (const el of before.boxes.keys())
    if (el.isConnected && row(el)) return false;
  return [...root.querySelectorAll(GLIDERS)].some(row);
}

function changed(root: Element, before: Snapshot): boolean {
  for (const [el, box] of before.boxes) {
    if (!el.isConnected) return true;
    const now = el.getBoundingClientRect();
    if (Math.abs(now.top - box.top) >= 1) return true;
    if (Math.abs(now.left - box.left) >= 1) return true;
  }
  for (const el of root.querySelectorAll(GLIDERS)) {
    if (!before.boxes.has(el)) return true;
  }
  const marks = marksNow(root);
  if (marks.size !== before.marks.size) return true;
  for (const key of marks.keys()) if (!before.marks.has(key)) return true;
  return false;
}

const timing = (ms: number, delay = 0): KeyframeAnimationOptions => ({
  duration: ms,
  delay,
  easing: EASE.OUT,
  fill: 'backwards',
  id: LAYOUT_GLIDE,
});

function draw(
  root: Element,
  before: Snapshot,
  removed: readonly { node: Element; parent: Node; next: Node | null }[],
  kind: GlideKind,
  options: GlideOptions
): void {
  const t = TIMING[kind];
  // 0. A glide still running in this pane from the last press stops where the snapshot saw it, so this one starts there.
  cutGlidesIn(root);
  for (const a of root.getAnimations({ subtree: true })) {
    if (a.id === LANDING_SLIDE) a.cancel();
  }
  // 1. Every read first: a glide moves its element from its first frame.
  const tops = new Map<Element, { from: number; to: number }>();
  const lefts = new Map<Element, number>();
  before.boxes.forEach((box, el) => {
    if (!el.isConnected) return;
    const now = el.getBoundingClientRect();
    tops.set(el, { from: box.top, to: now.top });
    lefts.set(el, box.left - now.left);
  });
  const moved = new Map([...tops].map(([el, { from, to }]) => [el, from - to]));
  const parentOf = (el: Element): Element | null =>
    el.parentElement?.closest(GLIDERS) ?? null;
  const own = ownShifts(moved, parentOf);
  // KAN-996. Only a reorder moves sideways, finds rows drawn anew, or fades split marks: every other glide stays as approved.
  const reorder = kind === 'reorder';
  const ownX = reorder
    ? ownShifts(lefts, parentOf)
    : new Map<Element, number>();
  // KAN-996. A tab row drawn anew (its group gone, its split ended): found by its tab, it glides from its old box, less what carries it.
  const carried = (el: Element, by: ReadonlyMap<Element, number>): number => {
    for (let p = parentOf(el); p !== null; p = parentOf(p)) {
      const shift = by.get(p);
      if (shift !== undefined && Math.abs(shift) >= 1) return shift;
    }
    return 0;
  };
  const rejoined = new Map<Element, Element>();
  (reorder ? root.querySelectorAll(TAB_ROW) : []).forEach((el) => {
    const key = tabKeyOf(el);
    const old = key === null ? undefined : before.rows.get(key);
    if (old === undefined || old.el === el || old.el.isConnected) return;
    rejoined.set(el, old.el);
    const now = el.getBoundingClientRect();
    const dy = old.box.top - now.top - carried(el, moved);
    const dx = old.box.left - now.left - carried(el, lefts);
    if (Math.abs(dy) >= 1) own.set(el, dy);
    if (Math.abs(dx) >= 1) ownX.set(el, dx);
  });
  const holdsRejoined = (el: Element): boolean =>
    [...rejoined.keys()].some((row) => el.contains(row));
  const longest = Math.max(0, ...[...own.values()].map(Math.abs));
  const moveMs =
    kind === 'reorder' && longest > LONG_MOVE_PX ? LONG_MOVE_MS : GLIDE_MS;
  const arrived = [...root.querySelectorAll(GLIDERS)].filter(
    (el) => !before.boxes.has(el) && !rejoined.has(el)
  );
  // Only the outermost arrival fades; its rows come with it.
  const arrivedSet = new Set(arrived);
  const outermost = (el: Element): boolean => {
    for (let up = parentOf(el); up !== null; up = parentOf(up)) {
      if (arrivedSet.has(up)) return false;
    }
    return true;
  };
  // Where each scrolled list is clipped while things glide: its end, or the
  // visible bottom when it ends above that, so nothing on screen is cut.
  const holds = scrolledContents(root, [...tops.keys(), ...arrived]).flatMap(
    (content) => {
      const sc = content.parentElement;
      if (!(content instanceof HTMLElement) || sc === null) return [];
      const visibleBottom =
        sc.getBoundingClientRect().top + sc.clientTop + sc.clientHeight;
      const end = content.getBoundingClientRect().bottom;
      return [{ content, margin: Math.max(0, Math.ceil(visibleBottom - end)) }];
    }
  );
  const arrivalBoxes = arrived
    .filter(outermost)
    .map((el) => ({ el, box: boxOf(el) }))
    .filter(({ box }) => inView(box.top, box.bottom));
  const strips: { el: HTMLElement; by: number }[] = [];
  before.strips.forEach((height, el) => {
    if (!el.isConnected || !(el instanceof HTMLElement)) return;
    const by = el.getBoundingClientRect().height - height;
    if (Math.abs(by) >= 1) strips.push({ el, by });
  });
  // What left: each removed root that held something that glided, placed by the first of those.
  const leaving = removed.flatMap(({ node, parent, next }) => {
    if (node.isConnected || !(parent instanceof HTMLElement)) return [];
    const inside = [...before.boxes].filter(([el]) => node.contains(el));
    if (inside.length === 0) return [];
    const [first, box] = inside.reduce((a, b) => (b[1].top < a[1].top ? b : a));
    const bottom = Math.max(...inside.map(([, b]) => b.bottom));
    if (!inView(box.top, bottom)) return [];
    // The rows that glide to their new place leave no copy behind.
    const hide = [...rejoined.values()]
      .filter((old) => node.contains(old))
      .map((old) => pathTo(node, old));
    return [
      {
        node,
        parent,
        next,
        path: pathTo(node, first),
        hide,
        box,
        tucksUnder: kind === 'delete' && isGroupOrWindow(node),
        width: parent.clientWidth,
      },
    ];
  });

  // KAN-996. The split marks that went, and those that came, by their row's tab.
  const marks = reorder ? marksNow(root) : new Map<string, Element>();
  const marksGone = reorder
    ? [...before.marks]
        .filter(
          ([key, m]) => !marks.has(key) && inView(m.rect.top, m.rect.bottom)
        )
        .map(([, m]) => m)
    : [];
  const marksCome = [...marks]
    .filter(([key]) => !before.marks.has(key))
    .map(([, el]) => el);
  const returns = options.lightReturns
    ? [...root.querySelectorAll(TAB_ROW)].filter((el) => {
        const key = tabKeyOf(el);
        return key !== null && !before.rows.has(key);
      })
    : [];

  // From a row's top to the top of the next row below it, where it is now; its own height when none.
  const pitchAt = (box: Box): number => {
    let next = Infinity;
    for (const { to } of tops.values()) {
      if (to >= box.bottom - 1 && to < next) next = to;
    }
    return (Number.isFinite(next) ? next : box.bottom) - box.top;
  };

  // The rows that close over (or open from) a region: the nearest mover below it.
  const lineBelow = (
    bottom: number,
    closing: boolean
  ): { from: number; to: number } | null => {
    let best: { from: number; to: number } | null = null;
    for (const { from, to } of tops.values()) {
      if (Math.abs(from - to) < 1) continue;
      const edge = closing ? from : to;
      if (edge < bottom - 1) continue;
      if (best === null || edge < (closing ? best.from : best.to))
        best = { from, to };
    }
    return best;
  };

  // 2. Then every move.
  const hold = ++holdCount;
  holdIds.set(root, hold);
  holds.forEach(({ content, margin }) => {
    if (!held.has(content))
      held.set(content, {
        overflow: content.style.overflow,
        margin: content.style.overflowClipMargin,
        position: content.style.position,
      });
    content.style.overflow = 'clip';
    content.style.overflowClipMargin = `${margin}px`;
    // KAN-1013. The leaving copies are placed absolutely: held, the list is
    // their containing block, so its clip takes them in too and a copy
    // gliding past its end never makes the page itself scroll.
    if (getComputedStyle(content).position === 'static')
      content.style.position = 'relative';
  });
  new Set([...own.keys(), ...ownX.keys()]).forEach((el) =>
    el.animate(
      [
        {
          transform: `translate(${ownX.get(el) ?? 0}px, ${own.get(el) ?? 0}px)`,
        },
        { transform: 'none' },
      ],
      { duration: moveMs, easing: EASE.OUT, id: LANDING_SLIDE }
    )
  );
  liftTheMover(own);
  strips.forEach(({ el, by }) =>
    el.animate([{ marginBottom: `${by}px` }, { marginBottom: '0px' }], {
      ...timing(moveMs),
      fill: 'none',
    })
  );
  // The tops of the rows that were there before, where they are now.
  const stayers = [...tops.values()].map(({ to }) => to);
  // A row that comes back is never clipped: Chrome can draw a clip-path
  // animation's first frame again as it ends, a one-frame flash of the rows
  // hidden. It waits instead until the rows gliding down have all but passed it.
  arrivalBoxes.forEach(({ el, box }) => {
    const line = lineBelow(box.bottom, false);
    // KAN-988 (his picks B, rounds 4 and 5). A new session at the top of its
    // list comes down out from under the list's top edge: with the rows below
    // it, or, when they made room already (a drop's open gap), into that room.
    // Never half there, so it cannot read as a flash. Several new at the top
    // come down together, as one (KAN-991 pick A).
    const by = line !== null ? line.to - line.from : pitchAt(box);
    if (kind === 'arrive' && by >= 1 && onlyArrivalsAbove(el, box, stayers)) {
      el.animate(
        [{ transform: `translateY(${-by}px)` }, { transform: 'none' }],
        { duration: moveMs, easing: EASE.OUT, id: LANDING_SLIDE }
      );
      return;
    }
    // KAN-991 (pick C). Lower down, the row above is the edge it comes out
    // from under, as the list's top edge is above.
    if (kind === 'arrive' && el instanceof HTMLElement) {
      slideOutFromUnder(el, box.bottom - box.top);
      return;
    }
    // KAN-998. A group or window a delete took back comes out from under the
    // row above as far as the rows below go down, so the gap between them
    // holds on every frame.
    if (kind === 'delete' && el instanceof HTMLElement && isGroupOrWindow(el)) {
      slideOutFromUnder(
        el,
        line !== null ? line.to - line.from : box.bottom - box.top
      );
      return;
    }
    const wait =
      line === null ? 0 : uncoveredAt(box.bottom, line.from, line.to) * moveMs;
    // A band that comes back holding rows gliding into it: everything but those rows fades in.
    const fading = (at: Element): Element[] =>
      rejoined.has(at)
        ? []
        : holdsRejoined(at)
          ? [...at.children].flatMap(fading)
          : [at];
    fading(el).forEach((part) =>
      part.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        timing(t.in, Math.max(t.inDelay, wait))
      )
    );
  });
  marksCome.forEach((el) =>
    el.animate([{ opacity: 0 }, { opacity: 1 }], timing(t.out))
  );
  // Copies in three passes (insert, measure, place) so a Collapse all lays out twice, not per copy.
  const placed = leaving.flatMap(
    ({ node, parent, next, path, hide, box, tucksUnder, width }) => {
      if (!parent.isConnected) return [];
      const copy = node.cloneNode(true);
      const twin = copy instanceof Element ? follow(copy, path) : null;
      if (!(copy instanceof HTMLElement) || twin === null) return [];
      hide.forEach((at) => {
        const row = follow(copy, at);
        if (row instanceof HTMLElement) row.style.visibility = 'hidden';
      });
      stripHooks(copy);
      copy.inert = true;
      copy.setAttribute('aria-hidden', 'true');
      copy.dataset.leavingRow = '';
      Object.assign(copy.style, {
        position: 'absolute',
        left: '0px',
        top: '0px',
        width: `${width}px`,
        margin: '0',
        pointerEvents: 'none',
        transform: 'none',
      });
      parent.insertBefore(
        copy,
        next !== null && next.parentNode === parent ? next : null
      );
      copies.add(copy);
      return [{ copy, twin, box, tucksUnder, width }];
    }
  );
  // A split mark that went fades out where it was, over whatever row is there now.
  marksGone.forEach(({ el, rect, color }) => {
    const copy = el.cloneNode(true);
    if (!(copy instanceof HTMLElement)) return;
    stripHooks(copy);
    copy.removeAttribute('data-split');
    copy.inert = true;
    copy.setAttribute('aria-hidden', 'true');
    copy.dataset.leavingMark = '';
    Object.assign(copy.style, {
      position: 'fixed',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      margin: '0',
      color,
      pointerEvents: 'none',
    });
    root.appendChild(copy);
    copies.add(copy);
    const end = () => {
      copies.delete(copy);
      copy.remove();
    };
    copy
      .animate([{ opacity: 1 }, { opacity: 0 }], {
        ...timing(t.out),
        fill: 'forwards',
      })
      .finished.then(end, end);
  });
  // Laid out where it lands, widened so its first row is as wide as that row was.
  const widths = placed.map(({ twin }) => twin.getBoundingClientRect().width);
  placed.forEach(({ copy, box, width }, i) => {
    copy.style.width = `${width + box.width - widths[i]}px`;
  });
  const at = placed.map(({ copy, twin }) => ({
    twin: twin.getBoundingClientRect(),
    copy: copy.getBoundingClientRect(),
  }));
  placed.forEach(({ copy, box, tucksUnder }, i) => {
    // Then moved so its first row sits on that row's old box.
    const dx = box.left - at[i].twin.left;
    const dy = box.top - at[i].twin.top;
    copy.style.left = `${dx}px`;
    copy.style.top = `${dy}px`;
    // KAN-1013. The commit pulled its list's scroll back (a shorter list at
    // its end): every row there glides down that far, and so does the copy,
    // so it leaves with them rather than under them.
    const scroller = [...before.scrolls.keys()].find((sc) => sc.contains(copy));
    const pulled =
      scroller === undefined
        ? 0
        : (before.scrolls.get(scroller) ?? 0) - scroller.scrollTop;
    if (Math.abs(pulled) >= 1)
      copy.animate(
        [{ transform: 'none' }, { transform: `translateY(${pulled}px)` }],
        {
          duration: moveMs,
          easing: EASE.OUT,
          fill: 'forwards',
          id: LANDING_SLIDE,
        }
      );
    const end = () => {
      copies.delete(copy);
      copy.remove();
    };
    const top = at[i].copy.top + dy;
    const bottom = at[i].copy.bottom + dy;
    const line = lineBelow(bottom, true);
    // KAN-993 (his pick B, round 1b). An add taken back goes up under the row
    // above, as far as the rows below come up, and never fades: its arrival
    // played backwards. A deleted group or window leaves the same way (KAN-998).
    if (kind === 'depart' || tucksUnder) {
      copy.style.overflow = 'clip';
      const by = line === null ? bottom - top : line.from - line.to;
      const slides = [...copy.children].map((child) =>
        child.animate(
          [{ transform: 'none' }, { transform: `translateY(${-by}px)` }],
          { ...timing(moveMs), fill: 'forwards' }
        )
      );
      Promise.all(slides.map((a) => a.finished)).then(end, end);
      return;
    }
    const fade = copy.animate([{ opacity: 1 }, { opacity: 0 }], {
      ...timing(t.out),
      fill: 'forwards',
    });
    const clip =
      line === null ? null : clipAboveLine(top, bottom, line.from, line.to);
    const cut =
      clip === null
        ? null
        : copy.animate(clip, { ...timing(moveMs), fill: 'forwards' });
    Promise.all([fade.finished, cut?.finished]).then(end, end);
  });
  // The range is let go once everything this glide drew has landed (or a newer glide took over).
  const drawn = root
    .getAnimations({ subtree: true })
    .filter((a) => a.id === LAYOUT_GLIDE || a.id === LANDING_SLIDE);
  const release = () => {
    if (holdIds.get(root) === hold) releaseScrollRangeIn(root);
  };
  Promise.all(drawn.map((a) => a.finished)).then(release, release);
  // Last, and apart from the glide: a light-up holds no scroll range.
  const lit = [
    ...(options.light ?? []).flatMap((id) => [
      ...root.querySelectorAll(
        `[data-saved-tab-row="${CSS.escape(id)}"], [data-open-tab-id="${CSS.escape(id)}"]`
      ),
    ]),
    ...returns,
  ];
  lightUp(lit, options.lightReturns ? t.inDelay : 0);
}

// KAN-996 (pick G). Each row's own fill turns --row-light and back: the start and end are the row's own (its hover, say).
function lightUp(rows: readonly Element[], delay: number): void {
  if (rows.length === 0) return;
  const color = getComputedStyle(document.documentElement)
    .getPropertyValue('--row-light')
    .trim();
  if (color === '') return;
  rows.forEach((row) =>
    row.animate(
      [
        { backgroundColor: color, offset: 100 / LIGHT_MS },
        {
          backgroundColor: color,
          offset: 300 / LIGHT_MS,
          easing: 'ease-in-out',
        },
      ],
      { duration: LIGHT_MS, delay, id: ROW_LIGHT }
    )
  );
}

// Whether nothing but new rows shows between `box` and its scroll area's
// visible top: none of the rows that were there (`stayers`, their tops now).
function onlyArrivalsAbove(
  el: Element,
  box: Box,
  stayers: readonly number[]
): boolean {
  for (let up = el.parentElement; up !== null; up = up.parentElement) {
    const o = getComputedStyle(up).overflowY;
    if (o === 'auto' || o === 'scroll') {
      const top = up.getBoundingClientRect().top + up.clientTop;
      if (box.top < top - 1) return false;
      return !stayers.some((y) => y >= top - 1 && y < box.top - 1);
    }
  }
  return false;
}

// A new row below the top of its list: its own box clips it, as the list's
// top edge clips a row at the top, while what it holds comes down into it,
// out from under the row above. The clip is a style held for the glide, not
// an animated clip-path: Chrome can redraw such an animation's first frame as
// it ends, and on a row that stays that is a flash (KAN-984).
function slideOutFromUnder(row: HTMLElement, by: number): void {
  if (by < 1) return;
  const overflow = row.style.overflow;
  row.style.overflow = 'clip';
  const slides = [...row.children].map((child) =>
    child.animate(
      [{ transform: `translateY(${-by}px)` }, { transform: 'none' }],
      { duration: GLIDE_MS, easing: EASE.OUT, id: LANDING_SLIDE }
    )
  );
  const end = () => {
    row.style.overflow = overflow;
  };
  Promise.all(slides.map((a) => a.finished)).then(end, end);
}

// The child indexes from `root` down to `el`.
function pathTo(root: Element, el: Element): number[] {
  const path: number[] = [];
  for (let at = el; at !== root;) {
    const up = at.parentElement;
    if (up === null) break;
    path.unshift([...up.children].indexOf(at));
    at = up;
  }
  return path;
}

// The element at `path` under `root`, or null when the path leads nowhere.
function follow(root: Element, path: readonly number[]): Element | null {
  let at: Element | undefined = root;
  for (const i of path) at = at?.children.item(i) ?? undefined;
  return at ?? null;
}

// KAN-994 (his demo). The row that changed places against the rest (an edited
// session going up, a moved one coming back) glides over the rows it passes,
// not under: the one whose move is furthest from everyone else's, by more
// than a row, is drawn on top until it lands.
const LIFT_PX = 20;
function liftTheMover(own: ReadonlyMap<Element, number>): void {
  if (own.size < 2) return;
  const sorted = [...own.values()].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  let mover: Element | null = null;
  let far = 0;
  for (const [el, by] of own) {
    const off = Math.abs(by - median);
    if (off > far) {
      far = off;
      mover = el;
    }
  }
  if (!(mover instanceof HTMLElement) || far < LIFT_PX) return;
  const lifted = mover;
  const was = { position: lifted.style.position, zIndex: lifted.style.zIndex };
  if (getComputedStyle(lifted).position === 'static')
    lifted.style.position = 'relative';
  lifted.style.zIndex = '1';
  const end = () => {
    lifted.style.position = was.position;
    lifted.style.zIndex = was.zIndex;
  };
  const glides = lifted.getAnimations().filter((a) => a.id === LANDING_SLIDE);
  Promise.all(glides.map((a) => a.finished)).then(end, end);
}
