import { describe, expect, test } from 'vitest';

import {
  markerHeadArms,
  type PenPoint,
} from '../../components/common/markerPen';
import {
  curvePath,
  curveSamples,
  onSheet,
  savePdfPointerPaths,
  type ButtonBox,
  type PointerCurve,
  type SheetBox,
} from '../../components/export/savePdfPointerPaths';
import {
  POINTER_PUSH,
  pointerPushFrames,
  pushedCurve,
} from '../../components/export/savePdfPointerPush';

const { POSES, DURATION_MS, DELAY_MS } = POINTER_PUSH;
// A point well along the still line.
const SHEET_INDEX = 40;
const numbers = (s: string): number[] =>
  (s.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);
// The lower bend's distance from the still line's chord, a third along: 0 is straight there.
const slack = (c1: PenPoint, { from, to }: PointerCurve) =>
  Math.hypot(
    c1[0] - (from[0] + (to[0] - from[0]) / 3),
    c1[1] - (from[1] + (to[1] - from[1]) / 3)
  );
// A keyframe's curve, read back from its path.
const curveOf = (d: unknown): PointerCurve => {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = numbers(String(d));
  return { from: [x0, y0], c1: [x1, y1], c2: [x2, y2], to: [x3, y3] };
};
const between = (a: PointerCurve, b: PointerCurve, f: number): PointerCurve => {
  const mix = (p: PenPoint, q: PenPoint): PenPoint => [
    p[0] + (q[0] - p[0]) * f,
    p[1] + (q[1] - p[1]) * f,
  ];
  return {
    from: mix(a.from, b.from),
    c1: mix(a.c1, b.c1),
    c2: mix(a.c2, b.c2),
    to: mix(a.to, b.to),
  };
};

// Layouts the pointer is drawn in, as measured for savePdfPointerPaths' own tests.
const LAYOUTS: [string, ButtonBox, SheetBox][] = [
  ['1280', { left: 1000, width: 120, bottom: 100 }, { right: 1048, top: 140 }],
  [
    'ru, swung out',
    { left: 960, width: 120, bottom: 100 },
    { right: 1048, top: 140 },
  ],
  [
    'ru, risen',
    { left: 902.65625, width: 202.34375, bottom: 112 },
    { right: 1048, top: 149 },
  ],
  [
    '20px root',
    { left: 868.734375, width: 179.265625, bottom: 84.5 },
    { right: 1048, top: 127 },
  ],
  [
    'slim header, en',
    { left: 897.4, width: 150.6, bottom: 82 },
    { right: 1048, top: 118 },
  ],
  [
    'slim header, ru',
    { left: 846, width: 202, bottom: 82 },
    { right: 1048, top: 118 },
  ],
];

const draw = ([, button, sheet]: [string, ButtonBox, SheetBox]) =>
  savePdfPointerPaths(button, sheet, 1280)!;

// KAN-1089 (pick P1).
describe('the Save as PDF pointer’s push', () => {
  test('300ms after it shows: 300ms up, 180ms of give, 360ms to settle', () => {
    expect(DELAY_MS).toBe(300);
    expect(POSES.map((p) => Math.round(p.at * DURATION_MS))).toEqual([
      0, 300, 480, 660, 840,
    ]);
  });

  test('starts and ends on the still pointer', () => {
    const paths = draw(LAYOUTS[4]);
    const frames = pointerPushFrames(paths.curve, paths.angle, LAYOUTS[4][2])!;
    expect(frames.line[0].d).toBe(`path("${paths.line}")`);
    expect(frames.line[frames.line.length - 1].d).toBe(`path("${paths.line}")`);
    expect(frames.head[0].transform).toBe('translateY(0px)');
  });

  test('pushed, the tip rises 6px with the head, and the line goes 45% taut', () => {
    const paths = draw(LAYOUTS[4]);
    const frames = pointerPushFrames(paths.curve, paths.angle, LAYOUTS[4][2])!;
    expect(frames.tautScale).toBe(1);
    const peak = POSES.findIndex((p) => p.lift === 6);
    const pushed = curveOf(frames.line[peak].d);
    expect(pushed.to).toEqual([paths.curve.to[0], paths.curve.to[1] - 6]);
    expect(frames.head[peak].transform).toBe('translateY(-6px)');
    expect(slack(pushed.c1, paths.curve)).toBeCloseTo(
      slack(paths.curve.c1, paths.curve) * 0.55,
      9
    );
  });

  test('pushedCurve leaves the foot where it is', () => {
    const { curve } = draw(LAYOUTS[0]);
    expect(pushedCurve(curve, 0.45, 6).from).toEqual(curve.from);
  });

  test('let go, the give is in the tension: the tip is at rest while the line bulges past it', () => {
    const give = POSES[2];
    expect(give.lift).toBe(0);
    expect(give.taut).toBeLessThan(0);
  });

  test.each(LAYOUTS)(
    'pushes in every layout it is drawn in, and no frame, or any pose between two, touches the sheet (%s)',
    (_, button, sheet) => {
      const paths = savePdfPointerPaths(button, sheet, 1280);
      expect(paths).not.toBeNull();
      const frames = pointerPushFrames(paths!.curve, paths!.angle, sheet);
      expect(frames).not.toBeNull();
      expect(frames!.tautScale).toBeGreaterThan(0);
      // Read back from the frames, mixed as the browser mixes two paths.
      const poses = frames!.line.map((k) => curveOf(k.d));
      for (let k = 0; k < poses.length - 1; k++) {
        for (let f = 0; f <= 1; f += 1 / 40) {
          const at = between(poses[k], poses[k + 1], f);
          const points = [
            ...curveSamples(at),
            ...markerHeadArms(at.to, paths!.angle),
          ];
          expect(points.filter((p) => onSheet(sheet, p))).toEqual([]);
        }
      }
    }
  );

  test('where the full pull would touch the sheet between its poses, it pulls less rather than not at all', () => {
    // Measured: Russian under the slim header.
    const [, button, sheet] = LAYOUTS[5];
    const paths = savePdfPointerPaths(button, sheet, 1280)!;
    const touches = (at: PointerCurve) =>
      curveSamples(at).some((p) => onSheet(sheet, p));
    // Every keyframe of the full pull clears the sheet; a tenth of the way up,
    // the bend pulled in before the tip has risen far, it does not.
    expect(
      POSES.some((p) => touches(pushedCurve(paths.curve, p.taut, p.lift)))
    ).toBe(false);
    const early = pushedCurve(
      paths.curve,
      POSES[1].taut / 10,
      POSES[1].lift / 10
    );
    expect(touches(early)).toBe(true);
    const frames = pointerPushFrames(paths.curve, paths.angle, sheet)!;
    expect(frames.tautScale).toBeGreaterThan(0);
    expect(frames.tautScale).toBeLessThan(1);
  });

  test('under the slim header, every button width it draws for pushes too', () => {
    const sheet = { right: 1048, top: 118 };
    const still: number[] = [];
    for (let width = 100; width <= 247; width += 0.5) {
      const button = { left: sheet.right - width, width, bottom: 82 };
      const paths = savePdfPointerPaths(button, sheet, 1280)!;
      if (!pointerPushFrames(paths.curve, paths.angle, sheet))
        still.push(width);
    }
    expect(still).toEqual([]);
  });

  test('held still when even the lift alone would touch the sheet', () => {
    const paths = draw(LAYOUTS[4]);
    // A sheet whose corner the still line's top end crosses.
    const [x, y] = curveSamples(paths.curve)[SHEET_INDEX];
    expect(
      pointerPushFrames(paths.curve, paths.angle, { right: x, top: y })
    ).toBeNull();
    // CONTROL: its corner 1px clear of every point on the line, it pushes.
    const clear = {
      right: Math.min(...curveSamples(paths.curve).map(([px]) => px)) - 1,
      top: y,
    };
    expect(pointerPushFrames(paths.curve, paths.angle, clear)).not.toBeNull();
  });

  test('curvePath draws what the builder drew', () => {
    const paths = draw(LAYOUTS[0]);
    expect(curvePath(paths.curve)).toBe(paths.line);
  });
});
