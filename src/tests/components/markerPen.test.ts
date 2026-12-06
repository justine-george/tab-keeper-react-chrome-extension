import { describe, expect, test } from 'vitest';

import {
  MARKER_PEN,
  markerHead,
  markerHeadArms,
} from '../../components/common/markerPen';

const numbers = (d: string): number[] =>
  (d.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);

// KAN-1086. The one pen the app's pointing arrows draw with.
describe('markerHead', () => {
  test('runs arm, tip, arm, each arm 13px back and 0.55 rad off the line', () => {
    // A line heading right, ending at (100, 50).
    const n = numbers(markerHead([100, 50], 0));
    const [ax, ay, , , tx, ty, , , bx, by] = n;
    expect(n).toHaveLength(10);
    expect([tx, ty]).toEqual([100, 50]);
    for (const [x, y] of [
      [ax, ay],
      [bx, by],
    ]) {
      expect(Math.hypot(x - 100, y - 50)).toBeCloseTo(MARKER_PEN.HEAD_ARM, 9);
      expect(Math.abs(Math.atan2(50 - y, 100 - x))).toBeCloseTo(
        MARKER_PEN.HEAD_SPREAD,
        9
      );
    }
    // CONTROL: one arm above the line, one below.
    expect(Math.sign(ay - 50)).not.toBe(Math.sign(by - 50));
  });

  test('bows each arm: its control point is off the straight arm', () => {
    const n = numbers(markerHead([100, 50], 0));
    const [ax, ay, qx, qy] = n;
    const mid = [(ax + 100) / 2, (ay + 50) / 2];
    expect(Math.hypot(qx - mid[0], qy - mid[1])).toBeGreaterThan(1);
  });

  test('in a drawing scaled to px, the arms are 13px once drawn', () => {
    // 1.2 units per px, as the pin guide's doodle at 50px wide.
    const [[ax, ay]] = markerHeadArms([31, 11], -Math.PI / 2, 1.2);
    expect(Math.hypot(ax - 31, ay - 11) / 1.2).toBeCloseTo(13, 9);
  });
});
