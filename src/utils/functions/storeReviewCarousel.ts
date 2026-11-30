import { STORE_REVIEWS } from '../constants/storeReviews';

// KAN-1044. The review card's carousel of store reviews.

const COUNT = STORE_REVIEWS.length;

const mod = (n: number) => ((n % COUNT) + COUNT) % COUNT;

/**
 * The review a showing lands on, given the one the last showing landed on:
 * review 1 the first time, then the next one each time, round and round.
 */
export function landingAfter(lastLanded: number | null): number {
  return lastLanded === null ? 0 : mod(lastLanded + 1);
}

/** A stored review index, or null. Settings are unvalidated: anything else is never landed. */
export function readLandedReview(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < COUNT
    ? value
    : null;
}

/**
 * The strip holds the reviews three times over, so the carousel can move
 * either way from the middle lap and the spin has reviews to pass. A
 * position is a slot on it.
 */
export const STRIP = [...STORE_REVIEWS, ...STORE_REVIEWS, ...STORE_REVIEWS];

/** The review a position shows. */
export const reviewAt = (position: number): number => mod(position);

/** The same review's slot in the middle lap: where a move ends, without a visible jump. */
export const settledPosition = (position: number): number =>
  COUNT + mod(position);

/**
 * The spin as one damped spring, sampled into a CSS linear() easing: it
 * starts fast, slows, passes the stop by `overshoot` (a fraction of the whole
 * travel) once, and settles. One curve, so the speed never jumps between
 * a spin part and a settle part.
 */
export function spinEasing(overshoot: number): string {
  const run = (damping: number) => {
    const stiffness = 10;
    const steps = 2000;
    const dt = 1 / steps;
    let x = 0;
    let v = 4;
    let peak = 0;
    const samples: number[] = [];
    for (let i = 0; i <= steps; i++) {
      if (i % 20 === 0) samples.push(x);
      peak = Math.max(peak, x);
      v += (stiffness * stiffness * (1 - x) - 2 * damping * stiffness * v) * dt;
      x += v * dt;
    }
    return { overshot: peak - 1, samples };
  };
  // More damping, less overshoot: search for the damping that gives the one asked for.
  let low = 0.3;
  let high = 4;
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (run(middle).overshot > overshoot) low = middle;
    else high = middle;
  }
  const { samples } = run(high);
  samples[samples.length - 1] = 1;
  return `linear(${samples.map((n) => n.toFixed(4)).join(', ')})`;
}
