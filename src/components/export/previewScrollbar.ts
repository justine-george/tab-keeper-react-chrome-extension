import scrollbarCss from '../../styles/scrollbar.css?raw';
import type { ThemeColors } from '../../utils/constants/themePalettes';

// KAN-1096. The app's scrollbar in one palette's colours, as one stylesheet.
// The export page loads no App.css, so it wears this, and so does its preview.
export function scrollbarSheet(colors: ThemeColors): string {
  return `:root {
  --scrollbar-track: ${colors.SCROLLBAR_TRACK};
  --scrollbar-thumb: ${colors.SCROLLBAR_THUMB};
  --scrollbar-thumb-hover: ${colors.SCROLLBAR_THUMB_HOVER};
  --scrollbar-thumb-active: ${colors.SCROLLBAR_THUMB_ACTIVE};
}
${scrollbarCss}`;
}

const SHEET_ID = 'preview-scrollbar';

// Puts the sheet into the preview's document, or replaces the one there. The
// file's html is never touched, so what prints carries no scrollbar rules.
export function wearScrollbar(doc: Document | null, sheet: string): void {
  if (!doc?.head) return;
  let style = doc.getElementById(SHEET_ID);
  if (!style) {
    style = doc.createElement('style');
    style.id = SHEET_ID;
    doc.head.append(style);
  }
  style.textContent = sheet;
}
