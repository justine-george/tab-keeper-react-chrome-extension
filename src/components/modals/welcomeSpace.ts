// KAN-1059, S3b. The welcome cards' room, in px: the dialog's sides and bottom, and the gaps down from the cover.
export const WELCOME_SPACE = {
  SIDE: 24,
  BOTTOM: 24,
  COVER_TO_BRAND: 24,
  BRAND_TO_HEADLINE: 8,
  HEADLINE_TO_TEXT: 12,
  TEXT_TO_ACTIONS: 28,
} as const;

// The welcome dialogs' padding: none on top, where the cover sits.
export const welcomeDialogPadding = `0 ${WELCOME_SPACE.SIDE}px ${WELCOME_SPACE.BOTTOM}px`;
