import { describe, expect, test } from 'vitest';

import {
  arrowShape,
  arrowWay,
  type Point,
} from '../../components/tour/dragArrow';

// The numbers in a path, in order.
const numbers = (d: string): number[] =>
  (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe('arrowWay (KAN-1030 pick B: the way still to try)', () => {
  test('left to right first, then right to left, then none', () => {
    expect(arrowWay({ opened: false, saved: false })).toBe('opened');
    expect(arrowWay({ opened: true, saved: false })).toBe('saved');
    expect(arrowWay({ opened: true, saved: true })).toBeNull();
  });

  test('right to left tried first: left to right is the one left', () => {
    expect(arrowWay({ opened: false, saved: true })).toBe('opened');
  });
});

describe('arrowShape', () => {
  // The mock's measured ends (1280 × 800 full view, sample session).
  const tab: Point = { x: 700, y: 176 };
  const gap: Point = { x: 902, y: 304 };

  test('left to right: starts at the tab, ends at the gap, arching over', () => {
    const { line } = arrowShape('opened', tab, gap);
    const n = numbers(line);
    expect(n.slice(0, 2)).toEqual([700, 176]);
    expect(n.slice(-2)).toEqual([902, 304]);
    // The first control point lifts above the start: an arch, not a sag.
    expect(n[3]).toBeLessThan(176);
  });

  test('right to left: dips under both ends on the way back', () => {
    const live: Point = { x: 902, y: 384 };
    const session: Point = { x: 700, y: 352 };
    const n = numbers(arrowShape('saved', live, session).line);
    expect(n.slice(0, 2)).toEqual([902, 384]);
    expect(n.slice(-2)).toEqual([700, 352]);
    expect(n[3]).toBeGreaterThan(384);
    expect(n[5]).toBeGreaterThan(384);
  });

  // KAN-1086. The marker pen's head: arm, tip, arm, each arm bowed.
  test('the head is the pen’s, its tip the end, its arms 13px behind it along the curve', () => {
    const { head } = arrowShape('opened', tab, gap);
    const [ax, ay, , , tx, ty, , , bx, by] = numbers(head);
    expect([tx, ty]).toEqual([902, 304]);
    // Both arms trail to the left of a rightward end, one above and one below.
    expect(ax).toBeLessThan(902);
    expect(bx).toBeLessThan(902);
    expect(Math.sign(ay - 304)).not.toBe(Math.sign(by - 304));
    expect(Math.hypot(ax - 902, ay - 304)).toBeCloseTo(13, 6);
    expect(Math.hypot(bx - 902, by - 304)).toBeCloseTo(13, 6);
  });

  test('right to left: the head points up and left, into the session from under it', () => {
    const [ax, ay, , , tx, ty, , , bx, by] = numbers(
      arrowShape('saved', { x: 902, y: 384 }, { x: 700, y: 352 }).head
    );
    expect([tx, ty]).toEqual([700, 352]);
    expect(ay).toBeGreaterThan(352);
    expect(by).toBeGreaterThan(352);
    expect((ax + bx) / 2).toBeGreaterThan(700);
  });
});
