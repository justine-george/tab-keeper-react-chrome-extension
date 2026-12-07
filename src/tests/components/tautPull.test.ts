import { describe, expect, test } from 'vitest';

import {
  doodleLinePath,
  doodleScale,
  POINT_UP_DOODLE,
} from '../../components/common/pointUpDoodle';
import {
  pullLinePath,
  TAUT_PULL,
  tautPullKeyframes,
  type PullPose,
} from '../../components/common/tautPull';

const { POSES, PERIOD_MS } = TAUT_PULL;
const { line } = POINT_UP_DOODLE;
const numbers = (d: string): number[] =>
  (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
// How far the line's two bends sit off the straight line from foot to top.
const bend = (pose: PullPose): number => {
  const [fx] = line.from;
  const tx = line.to[0];
  const off = (x: number, t: number) => Math.abs(x - (fx + (tx - fx) * t));
  return off(pose.c1[0], 1 / 3) + off(pose.c2[0], 2 / 3);
};
const peak = POSES.reduce((a, b) => (b.lift > a.lift ? b : a));

// KAN-1087 (pick D2): the pin guide's arrow, pulled like a thread.
describe('the taut pull', () => {
  test('starts and ends on the line the arrow draws at rest', () => {
    const still = doodleLinePath(line.c1, line.c2, line.to);
    expect(pullLinePath(POSES[0])).toBe(still);
    expect(pullLinePath(POSES[POSES.length - 1])).toBe(still);
    expect(POSES[0].at).toBe(0);
    expect(POSES[POSES.length - 1].at).toBe(1);
  });

  test('poses run in order; the motion is done by 0.84s and then it rests', () => {
    const ats = POSES.map((p) => p.at);
    expect(ats).toEqual([...ats].sort((a, b) => a - b));
    const moving = POSES.filter((p) => p.lift !== 0);
    const settled = POSES[POSES.indexOf(moving[moving.length - 1]) + 1];
    expect(settled.at * PERIOD_MS).toBeCloseTo(840, 9);
  });

  test('pulled, the tip rises 10px at the guide’s 50x84 and the line goes taut', () => {
    expect(peak.lift * doodleScale(50, 84)).toBeCloseTo(10, 9);
    expect(peak.at * PERIOD_MS).toBeCloseTo(300, 9);
    expect(bend(peak)).toBeLessThan(bend(POSES[0]) / 2);
  });

  test('let go, it bends past rest and its tip drops under it', () => {
    const twang = POSES[POSES.indexOf(peak) + 1];
    expect(twang.lift).toBeLessThan(0);
    expect(bend(twang)).toBeGreaterThan(bend(POSES[0]));
  });

  test('the head rides on the line’s top in every keyframe', () => {
    const { line: lineFrames, head } = tautPullKeyframes();
    const lineTops = lineFrames
      .split('\n')
      .map((f) => numbers(f.slice(f.indexOf('path')))[7]);
    const headShifts = head
      .split('\n')
      .map((f) => numbers(f.slice(f.indexOf('translateY')))[0]);
    expect(lineTops).toHaveLength(POSES.length);
    lineTops.forEach((top, i) => expect(top - line.to[1]).toBe(headShifts[i]));
    // CONTROL: the peak frame moved, so the comparison is not of zeros.
    expect(headShifts).toContain(-12);
  });
});
