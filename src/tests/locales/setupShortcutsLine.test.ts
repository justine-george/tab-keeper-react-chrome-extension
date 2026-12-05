import { describe, expect, test } from 'vitest';

import { localeDicts } from '../setup/localeT';

// KAN-1074. The setup step's pointer names the page through {{page}}, filled
// with the locale's own "Shortcuts & gestures", and Settings in the locale's word.
const LINE = 'Every shortcut and gesture is listed in Settings › {{page}}.';
const OLD_HINT =
  "Opens Chrome's shortcut settings in a new tab. Close it to continue setup.";

describe.each(localeDicts)('%s setup shortcuts line', (lang, dict) => {
  test('has {{page}} exactly once', () => {
    expect(dict[LINE], `${lang} has no line`).toBeTruthy();
    expect(dict[LINE]?.split('{{page}}')).toHaveLength(2);
  });

  test('names Settings as the rail does', () => {
    expect(dict[LINE]).toContain(`${dict.Settings} › {{page}}`);
  });

  test('drops the old tab note', () => {
    expect(dict[OLD_HINT]).toBeUndefined();
  });
});
