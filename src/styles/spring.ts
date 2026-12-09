/** A spring as a CSS easing: the curve, and how long it runs to settle. */
export interface SpringEasing {
  easing: string;
  ms: number;
}

// (1 + wt)e^(-wt) = 0.001: within 0.1% of rest.
const SETTLED_WT = 9.233;
const STOPS = 48;

/**
 * A critically damped spring (no overshoot), x(t) = 1 - (1 + wt)e^(-wt), with
 * w = 2π / `responseMs` (the period it would swing at undamped), sampled into
 * a linear() easing. It leaves at rest and slows into place.
 */
export function criticalSpring(responseMs: number): SpringEasing {
  if (!Number.isFinite(responseMs) || responseMs <= 0)
    throw new RangeError(
      `A spring's response must be a positive time, not ${responseMs}`
    );
  const stops: string[] = [];
  for (let i = 0; i <= STOPS; i++) {
    const wt = (SETTLED_WT * i) / STOPS;
    stops.push(i === STOPS ? '1' : (1 - (1 + wt) * Math.exp(-wt)).toFixed(4));
  }
  return {
    easing: `linear(${stops.join(', ')})`,
    ms: Math.round((SETTLED_WT * responseMs) / (2 * Math.PI)),
  };
}
