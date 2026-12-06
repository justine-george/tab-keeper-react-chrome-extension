// KAN-411. The pin guide's hand-drawn up arrow, in its own viewBox units.
export const POINT_UP_DOODLE = {
  viewWidth: 60,
  viewHeight: 100,
  tip: { x: 31, y: 11 },
} as const;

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
