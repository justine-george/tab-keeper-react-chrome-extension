import { describe, expect, test } from 'vitest';

import { dictFor } from '../setup/localeT';

// KAN-1091. Fixes from the 2.7.0 native review, one reading each.
const WHATS_NEW_BODY =
  'See everything you have open in one full view, beside your saved sessions. Plus new themes, 13 languages and keyboard shortcuts.';
const SETUP_DONE =
  "Setup's done. Your theme, language and sync choices are all in Settings.";
const SETUP_KEPT = 'Setup closed. Your changes are kept.';
const TOUR_DONE =
  "That's the tour. Every shortcut and gesture is in Shortcuts & gestures.";

describe('ko setup and tour toasts', () => {
  const ko = dictFor('ko');
  // Bare 설정 is Settings, so "Setup closed" read "Settings closed".
  test('setup is 초기 설정, as Run setup again says', () => {
    expect(ko['Run setup again']).toContain('초기 설정');
    expect(ko[SETUP_DONE].startsWith('초기 설정')).toBe(true);
    expect(ko[SETUP_KEPT].startsWith('초기 설정')).toBe(true);
  });

  // Unquoted, it read "shortcuts and gestures are in shortcuts and gestures".
  test('the tour toast quotes its page name', () => {
    expect(ko[TOUR_DONE]).toContain(`“${ko['Shortcuts & gestures']}”`);
  });
});

describe('whole sentences', () => {
  // The only ja string that ended on a fragment (〜も。); the app is polite form.
  test('ja What’s new body ends in polite form', () => {
    expect(dictFor('ja')[WHATS_NEW_BODY]).toMatch(/(ます|ました)。$/u);
  });

  // Without the comma, "più nuovi temi" first reads "newer themes".
  test('it What’s new body sets off In più', () => {
    expect(dictFor('it')[WHATS_NEW_BODY]).toContain('In più, nuovi temi');
  });

  // Like Fliken stängdes. — a bare participle after the noun reads clipped.
  test('sv setup-closed toast uses the past passive', () => {
    expect(
      dictFor('sv')[SETUP_KEPT].startsWith('Konfigurationen stängdes.')
    ).toBe(true);
  });
});
