import type { ThemeColors } from '../hooks/useThemeColors';

/**
 * KAN-1072. A held window, tab or group row: the row press fill, and its
 * action strip's mask with it so the row stays one colour. Not under a drag
 * or a carry, which draw their own looks.
 *
 * `held` is the row's own press, written from the row (`&:active...`), so a
 * press on one of its buttons can leave it out.
 */
export function rowPressCss(colors: ThemeColors, held: string): string {
  return `
    html:not([data-dragging]):not([data-carrying]) ${held} {
      background-color: ${colors.ROW_PRESS_COLOR};
      [data-row-actions] {
        background-color: ${colors.ROW_PRESS_COLOR};
      }
    }
  `;
}

/** A header row held on its body: not on the chevron, title or a strip control. */
export const HEADER_HELD =
  "&:active:not(:has(button:active, [role='button']:active, [tabindex]:active, input:active))";

/** A tab row held: its button, the row's whole click target. */
export const TAB_HELD = '&:has(> button:active)';

/** Open now's window row held on Go to window, the button covering it past the chevron. */
export const GO_TO_WINDOW_HELD = '&:has(> :first-child > button:active)';
