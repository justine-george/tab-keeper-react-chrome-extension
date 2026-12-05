import { describe, expect, test } from 'vitest';

import {
  BB_PINK_THEME,
  BLUE_THEME,
  CHALK_THEME,
  CHARCOAL_THEME,
  DARKENHEIMER_THEME,
  LIGHT_THEME,
  WARM_LIGHT_THEME,
} from '../../hooks/useThemeColors';
import { contrast } from '../setup/contrast';

// KAN-1072. A held row's fill sat ΔE 1.4-2.0 from the selected fill in Chalk,
// Paper and Petal, so a press read as a second selected row until release.

const THEMES = {
  Paper: LIGHT_THEME,
  Parchment: WARM_LIGHT_THEME,
  Petal: BB_PINK_THEME,
  Graphite: DARKENHEIMER_THEME,
  Ink: BLUE_THEME,
  Chalk: CHALK_THEME,
  Charcoal: CHARCOAL_THEME,
};

const linear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

// CIE L*a*b* under D65, from a #RRGGBB.
function lab(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(linear);
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

// CIE76: under about 2.3, two flat fills read as one colour.
const deltaE = (a: string, b: string) => {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

describe.each(Object.entries(THEMES))('%s row press', (_, theme) => {
  test('is at least ΔE 6 from the selected fill', () => {
    expect(
      deltaE(theme.ROW_PRESS_COLOR, theme.SELECTION_COLOR)
    ).toBeGreaterThanOrEqual(6);
  });

  test('lies past selected from hover, so it is the deepest row fill', () => {
    expect(deltaE(theme.ROW_PRESS_COLOR, theme.HOVER_COLOR)).toBeGreaterThan(
      deltaE(theme.SELECTION_COLOR, theme.HOVER_COLOR)
    );
  });

  test('keeps the row text at 4.5:1', () => {
    expect(
      contrast(theme.TEXT_COLOR, theme.ROW_PRESS_COLOR)
    ).toBeGreaterThanOrEqual(4.5);
  });
});
