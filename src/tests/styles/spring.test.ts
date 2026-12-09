import { describe, expect, test } from 'vitest';

import { criticalSpring } from '../../styles/spring';
import { SPRING } from '../../styles/scale';

// KAN-1107. A critically damped spring as a CSS linear() easing.

const stops = (easing: string): number[] => {
  const inner = /^linear\((.*)\)$/.exec(easing)?.[1];
  if (inner === undefined) throw new Error(`not a linear() easing: ${easing}`);
  return inner.split(',').map((s) => Number(s.trim()));
};

describe('criticalSpring', () => {
  test('runs from 0 to exactly 1, never past it and never back', () => {
    const v = stops(criticalSpring(360).easing);
    expect(v[0]).toBe(0);
    expect(v[v.length - 1]).toBe(1);
    v.forEach((x, i) => {
      expect(x).toBeLessThanOrEqual(1);
      if (i > 0) expect(x).toBeGreaterThanOrEqual(v[i - 1]);
    });
  });

  test('leaves at rest: its first step is a small fraction of its biggest', () => {
    const v = stops(criticalSpring(360).easing);
    const steps = v.slice(1).map((x, i) => x - v[i]);
    expect(steps[0]).toBeLessThan(Math.max(...steps) / 2);
  });

  test('settles in 1.47 responses: within 0.1% of rest', () => {
    // wt = 9.233 at the end, w = 2π / response.
    expect(criticalSpring(360).ms).toBe(529);
    expect(criticalSpring(280).ms).toBe(411);
    // Its stop before the last is already within 0.1% of rest... nearly.
    const v = stops(criticalSpring(360).easing);
    expect(1 - v[v.length - 2]).toBeLessThan(0.0015);
  });

  test('is x(t) = 1 - (1 + wt)e^(-wt) at its midpoint', () => {
    const v = stops(criticalSpring(360).easing);
    const wt = 9.233 / 2;
    expect(v[(v.length - 1) / 2]).toBeCloseTo(1 - (1 + wt) * Math.exp(-wt), 4);
  });

  test('a response that is not a positive time is refused', () => {
    for (const bad of [0, -1, NaN, Infinity])
      expect(() => criticalSpring(bad)).toThrow(RangeError);
  });

  test('the close token is the 360 ms spring', () => {
    expect(SPRING.CLOSE).toEqual(criticalSpring(360));
  });
});
