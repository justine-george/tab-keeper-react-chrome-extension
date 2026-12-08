// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';

import {
  scrollbarSheet,
  wearScrollbar,
} from '../../components/export/previewScrollbar';
import {
  CHALK_THEME,
  CHARCOAL_THEME,
} from '../../utils/constants/themePalettes';

// KAN-1096. The export page and its preview wear the app's scrollbar in the
// page's scheme. e2e/export-scrollbar.spec.ts checks the paint.
describe('the export scrollbar sheet', () => {
  test("publishes the palette's four scrollbar colours", () => {
    const sheet = scrollbarSheet(CHARCOAL_THEME);
    expect(sheet).toContain(
      `--scrollbar-track: ${CHARCOAL_THEME.SCROLLBAR_TRACK};`
    );
    expect(sheet).toContain(
      `--scrollbar-thumb: ${CHARCOAL_THEME.SCROLLBAR_THUMB};`
    );
    expect(sheet).toContain(
      `--scrollbar-thumb-hover: ${CHARCOAL_THEME.SCROLLBAR_THUMB_HOVER};`
    );
    expect(sheet).toContain(
      `--scrollbar-thumb-active: ${CHARCOAL_THEME.SCROLLBAR_THUMB_ACTIVE};`
    );
  });

  test("carries the app's rules, :active after :hover (KAN-188)", () => {
    const sheet = scrollbarSheet(CHALK_THEME);
    expect(sheet).toContain('::-webkit-scrollbar {\n  width: 10px;');
    expect(sheet.indexOf('::-webkit-scrollbar-thumb:active')).toBeGreaterThan(
      sheet.indexOf('::-webkit-scrollbar-thumb:hover')
    );
  });

  test("goes into the preview's document once, and is replaced, not added to", () => {
    const doc = document.implementation.createHTMLDocument('file');
    wearScrollbar(doc, scrollbarSheet(CHALK_THEME));
    wearScrollbar(doc, scrollbarSheet(CHARCOAL_THEME));
    const sheets = doc.head.querySelectorAll('style');
    expect(sheets).toHaveLength(1);
    expect(sheets[0].textContent).toContain(CHARCOAL_THEME.SCROLLBAR_THUMB);
    expect(sheets[0].textContent).not.toContain(CHALK_THEME.SCROLLBAR_THUMB);
  });

  test('a frame with no document yet is left alone', () => {
    expect(() =>
      wearScrollbar(null, scrollbarSheet(CHALK_THEME))
    ).not.toThrow();
  });
});
