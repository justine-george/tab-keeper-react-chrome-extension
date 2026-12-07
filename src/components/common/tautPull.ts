import { EASE } from '../../styles/scale';
import { doodleLinePath, POINT_UP_DOODLE } from './pointUpDoodle';

// KAN-1087 (pick D2). The pin guide's arrow while it waits: pulled up, its line
// goes taut; let go, it twangs past rest, wobbles once and settles. Then rests.

type At = readonly [number, number];

export interface PullPose {
  // Where in the period, 0 to 1.
  at: number;
  c1: At;
  c2: At;
  // How far the tip is above rest, in viewBox units; below rest is negative.
  lift: number;
  // The curve to the next pose.
  ease?: string;
}

const { c1: REST_C1, c2: REST_C2 } = POINT_UP_DOODLE.line;
const rest = (at: number, ease?: string): PullPose => ({
  at,
  c1: REST_C1,
  c2: REST_C2,
  lift: 0,
  ease,
});
// The mock's curves: let go, it speeds up; the wobbles swing evenly.
const LET_GO = 'cubic-bezier(0.5, 0, 0.75, 0)';
const SWING = 'ease-in-out';

export const TAUT_PULL = {
  PERIOD_MS: 3000,
  POSES: [
    rest(0, EASE.OUT),
    // 300ms up, 12 units (10px as drawn), the S near straight.
    { at: 0.1, c1: [26, 66], c2: [35, 38], lift: 12, ease: LET_GO },
    // Past rest: more bend than at rest, the tip 3 under it.
    { at: 0.16, c1: [19, 72], c2: [43, 50], lift: -3, ease: SWING },
    { at: 0.22, c1: [24, 69], c2: [38, 47], lift: 1, ease: SWING },
    rest(0.28),
    rest(1),
  ] satisfies PullPose[],
} as const;

// The line at a pose. Its top keeps the tip's x and rises with the lift.
export function pullLinePath(pose: PullPose): string {
  const [x, y] = POINT_UP_DOODLE.line.to;
  return doodleLinePath(pose.c1, pose.c2, [x, y - pose.lift]);
}

// CSS keyframe bodies for the line and the head, which rides on the line's top.
// A transform on an SVG path moves it in viewBox units, so the lift needs no scaling.
export function tautPullKeyframes(): { line: string; head: string } {
  const frame = (pose: PullPose, body: string) =>
    `${Math.round(pose.at * 1000) / 10}% { ${body}${pose.ease ? ` animation-timing-function: ${pose.ease};` : ''} }`;
  return {
    line: TAUT_PULL.POSES.map((p) =>
      frame(p, `d: path("${pullLinePath(p)}");`)
    ).join('\n'),
    head: TAUT_PULL.POSES.map((p) =>
      frame(p, `transform: translateY(${-p.lift}px);`)
    ).join('\n'),
  };
}
