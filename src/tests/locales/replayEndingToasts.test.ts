import { describe, expect, test } from 'vitest';

import { localeDicts } from '../setup/localeT';

// KAN-1075. TOAST_MESSAGES' SETUP_REPLAY_DONE, SETUP_REPLAY_KEPT and TOUR_REPLAY_DONE (common.ts reads window, so spelled out here).
const SETUP =
  "Setup's done. Your theme, language and sync choices are all in Settings.";
const KEPT = 'Setup closed. Your changes are kept.';
const OLD_SETUP = 'All set. Change any of it here in Settings.';
const TOUR =
  "That's the tour. Every shortcut and gesture is in Shortcuts & gestures.";

// The replay toasts in every language; the tour's names the page as the rail does.
describe.each(localeDicts)('%s replay toasts', (lang, dict) => {
  test('has all three, and not the first setup wording', () => {
    expect(dict[SETUP], lang).toBeTruthy();
    expect(dict[KEPT], lang).toBeTruthy();
    expect(dict[TOUR], lang).toBeTruthy();
    expect(dict[OLD_SETUP]).toBeUndefined();
  });

  test('the tour toast names Shortcuts & gestures in this language', () => {
    expect(dict[TOUR]).toContain(dict['Shortcuts & gestures']);
  });
});
