import { markerHeadArms, type PenPoint } from '../common/markerPen';
import { EASE } from '../../styles/scale';
import {
  curvePath,
  curveSamples,
  type PointerCurve,
  type SheetBox,
} from './savePdfPointerPaths';

// KAN-1089 (pick P1). Once, as the pointer first shows: pushed at Save as PDF…,
// its tip rises and the line pulls taut; let go, one small give, and it settles.

export interface PushPose {
  // Where in the push, 0 to 1.
  at: number;
  // How far the lower bend has moved toward the straight line from foot to
  // tip: 1 is straight; below 0 it bulges past rest.
  taut: number;
  // How far the tip, and the end of the line with it, has risen, in px.
  lift: number;
  // The curve to the next pose.
  ease?: string;
}

// The mock's curves: let go, it speeds up; the give swings evenly.
const LET_GO = 'cubic-bezier(0.5, 0, 0.75, 0)';
const SWING = 'ease-in-out';

export const POINTER_PUSH = {
  DELAY_MS: 300,
  DURATION_MS: 840,
  POSES: [
    { at: 0, taut: 0, lift: 0, ease: EASE.OUT },
    // 300ms: 6px up, straight up (the button is above the tip), half taut.
    // Along the head's slant, or straighter, it crosses the sheet's corner.
    { at: 300 / 840, taut: 0.45, lift: 6, ease: LET_GO },
    // The give: the tension, not the tip, goes past rest.
    { at: 480 / 840, taut: -0.06, lift: 0, ease: SWING },
    { at: 660 / 840, taut: 0.02, lift: 0.5, ease: SWING },
    { at: 1, taut: 0, lift: 0 },
  ] satisfies PushPose[],
} as const;

// The curve at a pose: the lower bend toward the chord, the end raised.
export function pushedCurve(
  curve: PointerCurve,
  taut: number,
  lift: number
): PointerCurve {
  const { from, c1, c2, to } = curve;
  const chordThird = [
    from[0] + (to[0] - from[0]) / 3,
    from[1] + (to[1] - from[1]) / 3,
  ];
  return {
    from,
    c1: [
      c1[0] + (chordThird[0] - c1[0]) * taut,
      c1[1] + (chordThird[1] - c1[1]) * taut,
    ],
    c2: [c2[0], c2[1] - lift],
    to: [to[0], to[1] - lift],
  };
}

// Between two keyframes the browser mixes the control points in step, so each
// point on the line, and the head with the tip, moves straight from one pose
// to the next: does that stretch pass onto the sheet?
const passesOnto = (
  sheet: SheetBox,
  [ax, ay]: PenPoint,
  [bx, by]: PenPoint
) => {
  let lo = 0;
  let hi = 1;
  // u0 + du·s ≤ limit, for s in [lo, hi].
  const keep = (u0: number, du: number, limit: number) => {
    if (du === 0) {
      if (u0 > limit) hi = -1;
      return;
    }
    const s = (limit - u0) / du;
    if (du > 0) hi = Math.min(hi, s);
    else lo = Math.max(lo, s);
  };
  keep(ax, bx - ax, sheet.right);
  keep(-ay, ay - by, -sheet.top);
  return lo <= hi;
};

// Where the full pull would touch the sheet (a wider button, a larger text
// size), less of it: the lift moves the line off the corner, the pull onto it.
// From all of it down to none, a twentieth at a time.
export const TAUT_SCALES: readonly number[] = Array.from(
  { length: 21 },
  (_, i) => (20 - i) / 20
);

const touches = (
  curve: PointerCurve,
  angle: number,
  sheet: SheetBox,
  scale: number
): boolean => {
  const points = POINTER_PUSH.POSES.map((pose) => {
    const at = pushedCurve(curve, pose.taut * scale, pose.lift);
    return [...curveSamples(at), ...markerHeadArms(at.to, angle)];
  });
  return points
    .slice(1)
    .some((next, k) => next.some((b, i) => passesOnto(sheet, points[k][i], b)));
};

/**
 * The push's keyframes, for the line's path and the head's lift, at the most
 * of the pull (`tautScale`) under which no moment of it touches the sheet, as
 * the still pointer may not; null when even the lift alone would.
 */
export function pointerPushFrames(
  curve: PointerCurve,
  angle: number,
  sheet: SheetBox
): { line: Keyframe[]; head: Keyframe[]; tautScale: number } | null {
  const tautScale = TAUT_SCALES.find(
    (scale) => !touches(curve, angle, sheet, scale)
  );
  if (tautScale === undefined) return null;
  const poses = POINTER_PUSH.POSES;
  const ease = (pose: PushPose) =>
    pose.ease === undefined ? {} : { easing: pose.ease };
  return {
    line: poses.map((pose) => ({
      offset: pose.at,
      d: `path("${curvePath(pushedCurve(curve, pose.taut * tautScale, pose.lift))}")`,
      ...ease(pose),
    })),
    head: poses.map((pose) => ({
      offset: pose.at,
      transform: `translateY(${-pose.lift}px)`,
      ...ease(pose),
    })),
    tautScale,
  };
}
