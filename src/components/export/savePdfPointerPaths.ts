import { markerHead, markerHeadArms, type PenPoint } from '../common/markerPen';

/** Below this much ground right of the sheet, the pointer would crowd it. */
const MIN_ROOM_PX = 90;

export type ButtonBox = Pick<DOMRectReadOnly, 'left' | 'width' | 'bottom'>;
export type SheetBox = Pick<DOMRectReadOnly, 'right' | 'top'>;
type Point = PenPoint;

/** The line's cubic: from its foot, by two bends, to its tip under the button. */
export interface PointerCurve {
  from: Point;
  c1: Point;
  c2: Point;
  to: Point;
}

export interface PointerPaths {
  line: string;
  head: string;
  curve: PointerCurve;
  /** The head's direction, the curve's last tangent. */
  angle: number;
}

/** The point `t` of the way along a curve. */
export function curveAt({ from, c1, c2, to }: PointerCurve, t: number): Point {
  const u = 1 - t;
  const mix = (i: 0 | 1) =>
    u * u * u * from[i] +
    3 * u * u * t * c1[i] +
    3 * u * t * t * c2[i] +
    t * t * t * to[i];
  return [mix(0), mix(1)];
}

/** The builder's own test of a curve: 65 samples along it, none on the sheet. */
export const SHEET_SAMPLES = 65;
export const onSheet = (sheet: SheetBox, [x, y]: Point): boolean =>
  x <= sheet.right && y >= sheet.top;
export const curveSamples = (curve: PointerCurve): Point[] =>
  Array.from({ length: SHEET_SAMPLES }, (_, i) =>
    curveAt(curve, i / (SHEET_SAMPLES - 1))
  );

export const curvePath = ({ from, c1, c2, to }: PointerCurve): string =>
  `M${from[0]} ${from[1]} C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${to[0]} ${to[1]}`;

const APPROACH_DROPS = [50, 45, 40, 35, 30];
// KAN-880. How far right of the middle the tip may go, as a share of the button, and in what steps.
// At 1280 under the slim header that serves a button up to 247px wide; Russian's, the widest, is 202.
const TIP_LAST_ALONG = 0.75;
const TIP_STEP_PX = 4;

/**
 * KAN-826. One marker sweep from the ground right of the sheet up to just
 * under Save as PDF…, at its middle where the ground allows, with a
 * hand-drawn head, never over the file.
 * Null when the ground beside the sheet is narrower than MIN_ROOM_PX, or no
 * approach reaches a tip in the button's middle-to-last-quarter without
 * crossing the sheet. The geometry is r3 variation 2, as mocked.
 */
export function savePdfPointerPaths(
  button: ButtonBox,
  sheet: SheetBox,
  viewportRight: number
): PointerPaths | null {
  if (viewportRight - sheet.right < MIN_ROOM_PX) return null;
  // KAN-880. The middle first; where no approach reaches it over the ground, the tip steps right, never past the button's last quarter.
  const lastTipX = button.left + button.width * TIP_LAST_ALONG;
  const tips: number[] = [];
  for (let x = button.left + button.width / 2; x < lastTipX; x += TIP_STEP_PX) {
    tips.push(x);
  }
  // The last quarter's edge too, so no width's steps skip past the first clear tip.
  tips.push(lastTipX);
  for (const x1 of tips) {
    const paths = sweepTo(x1, button.bottom + 8, sheet);
    if (paths) return paths;
  }
  return null;
}

function sweepTo(x1: number, y1: number, sheet: SheetBox): PointerPaths | null {
  const x0 = sheet.right + 18,
    y0 = sheet.top + 120;
  const c1x = x0 + 70,
    c1y = y0 - 30;
  // The approach starts 40px right of the tip, or of the sheet's edge when the
  // tip is left of it (every language under KAN-880's header), so it comes in
  // over the ground.
  const c2x = Math.max(x1, sheet.right) + 40;
  // 50px below the tip is the mocked drop. Where that clips the file's corner
  // (Russian), the approach rises the least that clears it; past 30 the head
  // would point sideways, not up at the button, so there is no pointer.
  for (const drop of APPROACH_DROPS) {
    const curve: PointerCurve = {
      from: [x0, y0],
      c1: [c1x, c1y],
      c2: [c2x, y1 + drop],
      to: [x1, y1],
    };
    // The head follows the curve's last tangent.
    const angle = Math.atan2(-drop, x1 - c2x);
    const hits = (p: Point) => onSheet(sheet, p);
    if ([...curveSamples(curve), ...markerHeadArms([x1, y1], angle)].some(hits))
      continue;
    return {
      line: curvePath(curve),
      head: markerHead([x1, y1], angle),
      curve,
      angle,
    };
  }
  return null;
}
