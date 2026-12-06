import { DURATION, EASE } from '../../../../styles/scale';
import { lastInputWasKey } from '../../../../utils/functions/lastInput';
import { scrollerOf } from './holdReadingItem';

// KAN-1079 (his pick A). A pill, the Ways for switch or "+N more ways" changes
// the list in one commit; this draws the change: what stayed glides from where
// it was, what left fades out where it stood, what arrived fades in. Measure
// just before the state change, animate in a layout effect after it. From the
// keyboard, under Reduce motion, or with no Web Animations (jsdom), nothing moves.

/** What a page marks to move: a heading, an item, a way, an item's more/fewer button. */
export const MOTION_KEY = 'data-motion-key';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** One marked element: its box, and the key of the nearest marked element around it. */
export interface Placed {
  box: Box;
  parent: string | null;
}

export interface TaskMotionPlan {
  /** Stayed and moved, by how far it has to travel back, and for how long. */
  glide: { key: string; dx: number; dy: number; ms: number }[];
  /** New, and not inside something else new. */
  arrive: string[];
  /** Gone, and not inside something else gone. */
  leave: string[];
}

const GLIDE_MS = parseInt(DURATION.MOVE, 10);
// As layoutGlide: a long way takes FOLD's time, big moves get more.
const LONG_MOVE_PX = 200;
const LONG_MOVE_MS = parseInt(DURATION.FOLD, 10);
const FADE_MS = 150;
const ARRIVE_DELAY_MS = 50;

/**
 * Which keys glide, arrive and leave between two layouts. A child that stayed
 * travels only its own way, net of its parent's, since the parent's glide
 * carries it. A move under half a pixel is no move.
 */
export function planTaskMotion(
  before: ReadonlyMap<string, Placed>,
  after: ReadonlyMap<string, Placed>
): TaskMotionPlan {
  const glide: TaskMotionPlan['glide'] = [];
  const arrive: string[] = [];
  after.forEach((now, key) => {
    const was = before.get(key);
    if (!was) {
      if (now.parent === null || before.has(now.parent)) arrive.push(key);
      return;
    }
    let dx = was.box.left - now.box.left;
    let dy = was.box.top - now.box.top;
    const parentWas = now.parent === null ? undefined : before.get(now.parent);
    const parentNow = now.parent === null ? undefined : after.get(now.parent);
    if (parentWas && parentNow) {
      dx -= parentWas.box.left - parentNow.box.left;
      dy -= parentWas.box.top - parentNow.box.top;
    }
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    const ms = Math.hypot(dx, dy) > LONG_MOVE_PX ? LONG_MOVE_MS : GLIDE_MS;
    glide.push({ key, dx, dy, ms });
  });
  const leave: string[] = [];
  before.forEach((was, key) => {
    if (after.has(key)) return;
    if (was.parent === null || after.has(was.parent)) leave.push(key);
  });
  return { glide, arrive, leave };
}

/** The marked elements under root, and where each is. */
function place(root: Element): {
  placed: Map<string, Placed>;
  nodes: Map<string, HTMLElement>;
} {
  const placed = new Map<string, Placed>();
  const nodes = new Map<string, HTMLElement>();
  root.querySelectorAll<HTMLElement>(`[${MOTION_KEY}]`).forEach((el) => {
    const key = el.getAttribute(MOTION_KEY) ?? '';
    const up = el.parentElement?.closest(`[${MOTION_KEY}]`) ?? null;
    const r = el.getBoundingClientRect();
    placed.set(key, {
      box: { left: r.left, top: r.top, width: r.width, height: r.height },
      parent: up === null ? null : up.getAttribute(MOTION_KEY),
    });
    nodes.set(key, el);
  });
  return { placed, nodes };
}

/** The page as it stood before a press; null when nothing should move. */
export interface TaskLayout {
  placed: Map<string, Placed>;
  nodes: Map<string, HTMLElement>;
}

export function measureTaskLayout(root: Element): TaskLayout | null {
  const still =
    lastInputWasKey() ||
    typeof Element.prototype.animate !== 'function' ||
    (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  return still ? null : place(root);
}

const ANIMATION_ID = 'task-motion';
/** The element around the tasks, clipped while they glide. */
export const LIST = 'data-task-list';
const LAYER = 'data-task-motion-layer';

/** Draws the change from `before` to what root shows now. Root must be positioned. */
export function animateTaskChange(root: HTMLElement, before: TaskLayout): void {
  const now = place(root);
  const plan = planTaskMotion(before.placed, now.placed);

  // A newer press wins: what was still moving starts from where it is drawn now.
  now.nodes.forEach((el) =>
    el
      .getAnimations()
      .filter((a) => a.id === ANIMATION_ID)
      .forEach((a) => a.cancel())
  );

  plan.arrive.forEach((key) => {
    const fade = now.nodes.get(key)?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: FADE_MS,
      delay: ARRIVE_DELAY_MS,
      easing: EASE.OUT,
      fill: 'backwards',
    });
    if (fade) fade.id = ANIMATION_ID;
  });

  const moves: Animation[] = [];
  plan.glide.forEach(({ key, dx, dy, ms }) => {
    const move = now.nodes
      .get(key)
      ?.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: ms, easing: EASE.OUT }
      );
    if (!move) return;
    move.id = ANIMATION_ID;
    moves.push(move);
  });
  const list = root.querySelector<HTMLElement>(`[${LIST}]`);
  if (list && moves.length > 0) holdScrollRange(list, moves);

  if (plan.leave.length === 0) return;
  // What left fades out where it stood, as a copy no code can find.
  const layer = layerIn(root);
  const page = root.getBoundingClientRect();
  const leaving = new Set(plan.leave);
  const fades: Promise<void>[] = [];
  before.nodes.forEach((node, key) => {
    const placed = before.placed.get(key);
    if (!leaving.has(key) || !placed) return;
    const { box } = placed;
    const copy = node.cloneNode(true);
    if (!(copy instanceof HTMLElement)) return;
    [copy, ...copy.querySelectorAll(`[${MOTION_KEY}]`)].forEach((el) =>
      el.removeAttribute(MOTION_KEY)
    );
    Object.assign(copy.style, {
      position: 'absolute',
      top: `${box.top - page.top}px`,
      left: `${box.left - page.left}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      margin: '0',
      boxSizing: 'border-box',
      listStyle: 'none',
    });
    layer.append(copy);
    fades.push(
      copy
        .animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: FADE_MS,
          easing: EASE.OUT,
          fill: 'forwards',
        })
        .finished.catch(() => undefined)
        .then(() => copy.remove())
    );
  });
  void Promise.all(fades).then(() => {
    if (layer.childElementCount === 0) layer.remove();
  });
}

// What left fades out in a layer cut to the page, so a copy past the new end
// can't stretch the scroll range; under the pinned bar (z 3) and stuck headings (z 2).
function layerIn(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>(`:scope > [${LAYER}]`);
  if (found) return found;
  const layer = document.createElement('div');
  layer.setAttribute(LAYER, '');
  layer.setAttribute('aria-hidden', 'true');
  layer.inert = true;
  Object.assign(layer.style, {
    position: 'absolute',
    inset: '0',
    overflow: 'hidden',
    pointerEvents: 'none',
    zIndex: '1',
  });
  root.append(layer);
  return layer;
}

// KAN-985's way: while things glide, the list is clipped at its end, or at the
// pane's visible bottom when it ends above that, so nothing on screen is cut
// and what glides in from below can't stretch the scroll range.
let holds = 0;
const held = new Map<HTMLElement, { overflow: string; margin: string }>();

function holdScrollRange(list: HTMLElement, moves: readonly Animation[]) {
  const scroller = scrollerOf(list);
  if (!scroller) return;
  const visibleBottom =
    scroller.getBoundingClientRect().top +
    scroller.clientTop +
    scroller.clientHeight;
  const margin = Math.max(
    0,
    Math.ceil(visibleBottom - list.getBoundingClientRect().bottom)
  );
  if (!held.has(list))
    held.set(list, {
      overflow: list.style.overflow,
      margin: list.style.overflowClipMargin,
    });
  list.style.overflow = 'clip';
  list.style.overflowClipMargin = `${margin}px`;
  // A newer press holds it again; only the last to end lets go.
  const hold = ++holds;
  void Promise.all(moves.map((m) => m.finished.catch(() => undefined))).then(
    () => {
      const was = held.get(list);
      if (hold !== holds || !was) return;
      list.style.overflow = was.overflow;
      list.style.overflowClipMargin = was.margin;
      held.delete(list);
    }
  );
}
