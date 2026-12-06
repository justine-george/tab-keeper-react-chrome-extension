// KAN-411. The pin guide's hand-drawn up arrow, in its own viewBox units.
export const POINT_UP_DOODLE = {
  viewWidth: 60,
  viewHeight: 100,
  tip: { x: 31, y: 11 },
  // The line: a cubic from its foot up to just under the tip.
  line: { from: [30, 92], c1: [22, 70], c2: [40, 48], to: [31, 12] },
} as const;

type At = readonly [number, number];

// The line's path data, with its two bends and its top as given.
export function doodleLinePath(c1: At, c2: At, top: At): string {
  const [fx, fy] = POINT_UP_DOODLE.line.from;
  return `M${fx} ${fy} C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${top[0]} ${top[1]}`;
}

// Px per viewBox unit when drawn width x height px, under the default "meet" fit.
export function doodleScale(width: number, height: number): number {
  return Math.min(
    width / POINT_UP_DOODLE.viewWidth,
    height / POINT_UP_DOODLE.viewHeight
  );
}

// The tip's distance from the drawn box's left edge.
export function doodleTipFromLeft(width: number, height: number): number {
  const scale = doodleScale(width, height);
  return (
    (width - POINT_UP_DOODLE.viewWidth * scale) / 2 +
    POINT_UP_DOODLE.tip.x * scale
  );
}
