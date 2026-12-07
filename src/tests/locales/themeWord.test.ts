import { describe, expect, test } from 'vitest';

import { localeDicts } from '../setup/localeT';

// KAN-1091. The theme picker's label and the setup-done toast say "theme" with
// the word Pick a theme uses (hi had विषय-वस्तु, "subject matter"; de had Design).
const SETUP_DONE =
  "Setup's done. Your theme, language and sync choices are all in Settings.";

describe.each(localeDicts)('%s theme word', (lang, dict) => {
  // Three letters cover each language's plural or case ending (Themen/Thema, Темы/тему).
  const stem = dict['Themes'].toLowerCase().slice(0, 3);

  test('Themes uses the word Pick a theme uses', () => {
    expect(dict['Pick a theme'].toLowerCase(), lang).toContain(stem);
  });

  test('the setup-done toast uses it too', () => {
    expect(dict[SETUP_DONE].toLowerCase(), lang).toContain(stem);
  });
});
