import { describe, expect, test } from 'vitest';

import { localeDicts } from '../setup/localeT';

// KAN-1075. TOAST_MESSAGES' SETUP_REPLAY_DONE and TOUR_REPLAY_DONE (common.ts reads window, so spelled out here).
const SETUP = 'All set. Change any of it here in Settings.';
const TOUR =
  "That's the tour. Every shortcut and gesture is in Shortcuts & gestures.";

// Both replay toasts in every language; the tour's names the page as the rail does.
describe.each(localeDicts)('%s replay toasts', (lang, dict) => {
  test('has both', () => {
    expect(dict[SETUP], lang).toBeTruthy();
    expect(dict[TOUR], lang).toBeTruthy();
  });

  test('the tour toast names Shortcuts & gestures in this language', () => {
    expect(dict[TOUR]).toContain(dict['Shortcuts & gestures']);
  });
});
