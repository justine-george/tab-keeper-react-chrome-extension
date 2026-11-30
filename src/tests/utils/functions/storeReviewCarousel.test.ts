import { describe, expect, test } from 'vitest';

import {
  landingAfter,
  readLandedReview,
  reviewAt,
  settledPosition,
  spinEasing,
} from '../../../utils/functions/storeReviewCarousel';
import { STORE_REVIEWS } from '../../../utils/constants/storeReviews';

// KAN-1044. The review card's carousel of store reviews: where each showing
// lands, how a position on the strip maps to a review, and the spin's curve.

describe('the eight reviews', () => {
  test('are in the order decided on KAN-1044, review 1 first', () => {
    expect(STORE_REVIEWS).toHaveLength(8);
    expect(STORE_REVIEWS[0]).toBe(
      'Underrated extension, I tried dozens of them, this is the best.'
    );
    expect(STORE_REVIEWS[7]).toBe(
      'It is really useful for anyone operate multiple PC without fear of losing tabs'
    );
  });
});

describe('landingAfter', () => {
  test('the first showing lands on review 1', () => {
    expect(landingAfter(null)).toBe(0);
  });

  test('each later showing lands on the next review', () => {
    expect(landingAfter(0)).toBe(1);
    expect(landingAfter(6)).toBe(7);
  });

  test('after review 8 it comes round to review 1', () => {
    expect(landingAfter(7)).toBe(0);
  });
});

describe('readLandedReview', () => {
  test('a stored review index loads', () => {
    expect(readLandedReview(3)).toBe(3);
  });

  test.each([
    ['missing', undefined],
    ['null', null],
    ['negative', -1],
    ['past the last review', 8],
    ['fractional', 1.5],
    ['a string', '2'],
    ['NaN', Number.NaN],
  ])('%s loads as never landed', (_, value) => {
    expect(readLandedReview(value)).toBeNull();
  });
});

describe('positions on the strip', () => {
  test('a position names the review it shows, on any lap', () => {
    expect(reviewAt(0)).toBe(0);
    expect(reviewAt(8 + 3)).toBe(3);
    expect(reviewAt(16 + 7)).toBe(7);
  });

  test('settling moves a position into the middle lap, on the same review', () => {
    expect(settledPosition(8 + 2)).toBe(8 + 2);
    expect(settledPosition(7)).toBe(8 + 7);
    expect(settledPosition(16)).toBe(8);
  });
});

describe('spinEasing', () => {
  const points = (easing: string) =>
    easing
      .replace(/^linear\(/, '')
      .replace(/\)$/, '')
      .split(',')
      .map(Number);

  test('is a CSS linear() curve from 0 to 1', () => {
    const easing = spinEasing(0.01);
    expect(easing).toMatch(/^linear\(.*\)$/);
    const p = points(easing);
    expect(p[0]).toBe(0);
    expect(p[p.length - 1]).toBe(1);
  });

  test('passes the stop by the asked fraction, once, then settles', () => {
    const p = points(spinEasing(0.01));
    const peak = Math.max(...p);
    expect(peak).toBeGreaterThan(1.008);
    expect(peak).toBeLessThan(1.012);
    const top = p.indexOf(peak);
    // Rises all the way to the peak: no stall, no step back.
    for (let i = 1; i <= top; i++)
      expect(p[i]).toBeGreaterThanOrEqual(p[i - 1]);
    // Never dips back under the stop: it passes once.
    for (let i = top; i < p.length; i++)
      expect(p[i]).toBeGreaterThanOrEqual(0.999);
  });

  test('starts fast: most of the travel is in the first third', () => {
    const p = points(spinEasing(0.01));
    expect(p[Math.floor(p.length / 3)]).toBeGreaterThan(0.85);
  });

  test('no overshoot asked, none given', () => {
    const p = points(spinEasing(0));
    expect(Math.max(...p)).toBeLessThanOrEqual(1);
  });
});
