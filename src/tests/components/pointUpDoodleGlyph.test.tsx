import { describe, expect, test } from 'vitest';
import { render } from '@testing-library/react';

import { PointUpDoodleGlyph } from '../../components/common/glyphs';
import { MARKER_PEN } from '../../components/common/markerPen';
import {
  doodleScale,
  POINT_UP_DOODLE,
} from '../../components/common/pointUpDoodle';

// The guide draws it 50x84px (PinGuideModal); "meet" scales the viewBox by the tighter side.
const WIDTH = 50;
const HEIGHT = 84;
const numbers = (d: string): number[] =>
  (d.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);

// KAN-1086. The pin guide's arrow draws in the marker pen, at the size it is drawn.
describe('the pin guide’s arrow', () => {
  const draw = (width: number, height: number) =>
    render(<PointUpDoodleGlyph width={width} height={height} />).container;

  test.each([
    [WIDTH, HEIGHT],
    [30, 50],
    [100, 168],
  ])('at %ix%ipx its line is the pen’s 3px', (w, h) => {
    const svg = draw(w, h).querySelector('svg');
    const drawn = Number(svg?.getAttribute('stroke-width')) * doodleScale(w, h);
    expect(drawn).toBeCloseTo(MARKER_PEN.WIDTH, 9);
  });

  test('its head ends at the tip, arms 13px back, pointing straight up', () => {
    const head = draw(WIDTH, HEIGHT)
      .querySelector('[data-arrow-head]')
      ?.getAttribute('d');
    const [ax, ay, , , tx, ty, , , bx, by] = numbers(head ?? '');
    const { tip } = POINT_UP_DOODLE;
    const px = doodleScale(WIDTH, HEIGHT);
    expect([tx, ty]).toEqual([tip.x, tip.y]);
    expect(Math.hypot(ax - tip.x, ay - tip.y) * px).toBeCloseTo(13, 9);
    expect(Math.hypot(bx - tip.x, by - tip.y) * px).toBeCloseTo(13, 9);
    // Straight up: the arms trail level, either side of the tip.
    expect(ay).toBeCloseTo(by, 9);
    expect(tip.x - ax).toBeCloseTo(bx - tip.x, 9);
    expect(ay).toBeGreaterThan(tip.y);
  });
});
