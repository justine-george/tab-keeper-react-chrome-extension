import { describe, expect, test } from 'vitest';

import fr from '../../../public/locales/fr/translation.json';

// KAN-1046. French spaces before ; : ! ? and that space must not break, or the
// mark wraps alone onto the next line. Only the values are checked: the keys
// are English source text.
const dict: Record<string, string> = fr;
const breakingSpaceBeforeMark = /[ \t][;:!?]/;

describe('French keeps ; : ! ? on the line of the word before (KAN-1046)', () => {
  test('no string has a breaking space before those marks', () => {
    const wrong = Object.entries(dict).filter(([, text]) =>
      breakingSpaceBeforeMark.test(text)
    );
    expect(wrong).toEqual([]);
  });
});
