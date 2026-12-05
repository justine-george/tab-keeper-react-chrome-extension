import type { ThemeColors } from '../../hooks/useThemeColors';
import { ROW_RADIUS } from '../../styles/rowHighlight';
import { CORNER_SHAPE, RADIUS } from '../../styles/scale';
import { KEY_NAV_ATTRIBUTE } from '../../utils/functions/keyNav';

// KAN-689. `on`, a nested selector, only while the user navigates by keyboard
// (keyNav.ts). Every :focus-visible rule in the app is written under it.
// html, not :root: Emotion reads a leading colon as the parent's own pseudo.
export const whileKeyNav = (on: string): string =>
  `html[${KEY_NAV_ATTRIBUTE}] ${on}`;

// The app's keyboard focus ring (KAN-405 1A): 2px of TEXT_COLOR, 4px inside
// the control. ≥4.86:1 on the page, hover and pressed fills in every theme.
// `on` is the rule it draws under; a field's row passes its own (KAN-671).
export const focusRingCss = (
  COLORS: ThemeColors,
  on = '&:focus-visible'
): string => `
  ${whileKeyNav(on)} {
    outline: 2px solid ${COLORS.TEXT_COLOR};
    outline-offset: -4px;
  }
`;

// KAN-725. The same ring in currentColor, so it follows the control's ink in
// each state: DANGER_INK at rest, ON_DANGER_FILL once the fill turns red.
export const focusRingInInkCss = (on = '&:focus-visible'): string => `
  ${whileKeyNav(on)} {
    outline: 2px solid currentColor;
    outline-offset: -4px;
  }
`;

// KAN-671. The same ring on a ground of TEXT_COLOR, in PRIMARY_COLOR: a
// sliding pair's pressed half, under its knob.
export const focusRingOnTextGroundCss = (
  COLORS: ThemeColors,
  on: string
): string => `
  ${whileKeyNav(on)} {
    outline: 2px solid ${COLORS.PRIMARY_COLOR};
    outline-offset: -4px;
  }
`;

// KAN-671. The same ring 2px outside, for a control with no box to draw it
// in: a link in running text, a theme tile, a group title (KAN-685).
export const focusRingOutsideCss = (COLORS: ThemeColors): string => `
  ${whileKeyNav('&:focus-visible')} {
    outline: 2px solid ${COLORS.TEXT_COLOR};
    outline-offset: 2px;
  }
`;

// KAN-671. The same ring as a ::after of a positioned box, so it paints over
// the box's positioned children: a saved session's actions strip is opaque
// and would cover an outline's right edge.
export const focusRingAboveCss = (COLORS: ThemeColors, on: string): string => `
  ${whileKeyNav(on)}::after {
    content: '';
    position: absolute;
    inset: 2px;
    border: 2px solid ${COLORS.TEXT_COLOR};
    pointer-events: none;
  }
`;

// KAN-680 A2. A text field's ring is its edge: 2px of LABEL_L2_COLOR over the
// field's 1px border and 1px out, not the app's ring inside it (two boxes).
// ≥5.04:1 on the field's fill, ≥3.44:1 on any row fill around it.
export const fieldRingCss = (COLORS: ThemeColors): string => `
  ${whileKeyNav('&:focus-visible')} {
    outline: 2px solid ${COLORS.LABEL_L2_COLOR};
    outline-offset: -1px;
  }
`;

// KAN-677. A rename field's ring, drawn by the box the field fills, which
// this makes positioned: its tick is laid on the field's right end,
// positioned, and fills under the pointer, which covers an outline. Above the
// tick strips (z-index 1), under a row with an open menu (3). KAN-680 A2: at
// the box's edge, in the field ring's colour.
export const focusRingOverTickCss = (
  COLORS: ThemeColors,
  on: string,
  // KAN-721. A row with a gutter passes `0 -4px`, so the ring meets its field.
  inset = '0'
): string => `
  position: relative;
  ${whileKeyNav(on)}::after {
    content: '';
    position: absolute;
    inset: ${inset};
    border: 2px solid ${COLORS.LABEL_L2_COLOR};
    /* The field's corners (KAN-721). */
    border-radius: ${RADIUS.CONTROL};
    corner-shape: ${CORNER_SHAPE};
    pointer-events: none;
    z-index: 2;
  }
`;

// KAN-1073. A row whose own keyboard stop has focus (ClickableRow's rowStop):
// its title, its Go to window, a tab's button. Not a chevron or a strip control,
// which ring themselves.
export const ROW_STOP_FOCUSED = '&:has([data-row-stop]:focus-visible)';

// KAN-721. A row's ring: focusRingAboveCss's, inside the row's 4px-in fill
// (inset 2px of the padding box), its corners 2px inside the fill's.
export const focusRingRowCss = (COLORS: ThemeColors, on: string): string => `
  ${whileKeyNav(on)}::after {
    content: '';
    position: absolute;
    inset: 2px;
    border: 2px solid ${COLORS.TEXT_COLOR};
    border-radius: ${Number.parseFloat(ROW_RADIUS) - 2}px;
    corner-shape: ${CORNER_SHAPE};
    pointer-events: none;
  }
`;

// KAN-1073. A row's keyboard focus, as a session row's: the hover fill and the
// row's ring. The ring sits above the row's opaque strip, which would cover its
// right edge (z-index 1), and under a row with an open menu (3).
export const rowFocusCss = (
  COLORS: ThemeColors,
  on = ROW_STOP_FOCUSED
): string => `
  ${whileKeyNav(on)} {
    background-color: ${COLORS.HOVER_COLOR};
  }
  ${focusRingRowCss(COLORS, on)}
  ${whileKeyNav(on)}::after {
    z-index: 2;
  }
`;
