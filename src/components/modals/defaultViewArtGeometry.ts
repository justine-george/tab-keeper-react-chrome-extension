import { TAB_STRIP, TOOLBAR_ROW } from '../common/softArt';
import type { DefaultView } from '../../utils/functions/defaultView';

// KAN-1053, KAN-1061. The Default view pictures' geometry, in the picture's own units (its viewBox).
export const WINDOW = { X: 6, Y: 6, W: 208, H: 108 } as const;
export const MINT = 14;
// Tab Keeper's icon, in the window's own coordinates.
export const ICON_X = WINDOW.W - 24;
export const ICON_Y = TAB_STRIP + TOOLBAR_ROW / 2;
export const PAGE_LINES = 6;
// The picture's own units: its viewBox.
export const PICTURE = { W: 220, H: 120 } as const;
export const BELOW_TOOLBAR = TAB_STRIP + TOOLBAR_ROW;
// The compact view's popup card and the full view's panes, in the window's own coordinates.
export const POPUP = {
  X: ICON_X - 92 + 0.5,
  Y: BELOW_TOOLBAR + 3.5,
  W: 104,
  H: 70,
} as const;
export const FULL_APP = {
  X: 6,
  Y: BELOW_TOOLBAR + 5,
  W: WINDOW.W - 12,
  H: WINDOW.H - BELOW_TOOLBAR - 11,
} as const;

// KAN-1061. Where each picture draws its view, as shares of the picture: the view's middle and its bottom edge.
export const VIEW_IN_PICTURE: Record<
  DefaultView,
  { x: number; bottom: number }
> = {
  compact: {
    x: (WINDOW.X + POPUP.X + POPUP.W / 2) / PICTURE.W,
    bottom: (WINDOW.Y + POPUP.Y + POPUP.H) / PICTURE.H,
  },
  full: {
    x: (WINDOW.X + FULL_APP.X + FULL_APP.W / 2) / PICTURE.W,
    bottom: (WINDOW.Y + FULL_APP.Y + FULL_APP.H) / PICTURE.H,
  },
};
