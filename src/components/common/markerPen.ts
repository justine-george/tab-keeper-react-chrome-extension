// KAN-1086. The one pen the app's pointing arrows draw with: the Save as PDF
// pointer's marker line and bowed head. Lengths are screen px.
export const MARKER_PEN = {
  WIDTH: 3,
  HEAD_ARM: 13,
  HEAD_SPREAD: 0.55,
} as const;

export type PenPoint = readonly [number, number];

// The head's two arm ends, HEAD_ARM back from the tip and HEAD_SPREAD either
// side of the line's direction there. `unit` is drawing units per px.
export function markerHeadArms(
  tip: PenPoint,
  angle: number,
  unit = 1
): [PenPoint, PenPoint] {
  const [x, y] = tip;
  const arm = (turn: number): PenPoint => [
    x - MARKER_PEN.HEAD_ARM * unit * Math.cos(angle + turn),
    y - MARKER_PEN.HEAD_ARM * unit * Math.sin(angle + turn),
  ];
  return [arm(MARKER_PEN.HEAD_SPREAD), arm(-MARKER_PEN.HEAD_SPREAD)];
}

// The head as SVG path data: arm, tip, arm, each arm bowed a little outward.
export function markerHead(tip: PenPoint, angle: number, unit = 1): string {
  const [[ax, ay], [bx, by]] = markerHeadArms(tip, angle, unit);
  const [x1, y1] = tip;
  return `M${ax} ${ay} Q ${(ax + x1) / 2 + 2 * unit} ${(ay + y1) / 2 - unit}, ${x1} ${y1} Q ${(bx + x1) / 2 - unit} ${(by + y1) / 2 + 2 * unit}, ${bx} ${by}`;
}
