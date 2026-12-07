// Every overlay's z-index, low to high. A menu is over the toasts and the tour's
// dim: it is what the user just opened. The carried card is over everything, so
// a toast arriving mid-carry never covers what is being carried.
export const LAYER = {
  COACH_DIM: 1010,
  COACH_MARK: 1020,
  TOAST: 1050,
  MENU: 1060,
  CARRY_CARD: 1100,
} as const;
