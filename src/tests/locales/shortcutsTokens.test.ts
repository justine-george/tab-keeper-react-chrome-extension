import { describe, expect, test } from 'vitest';

import { UNSET_WAY } from '../../components/settings/rightpane/shortcuts/keycaps';
import { SHORTCUT_TASKS } from '../../components/settings/rightpane/shortcuts/shortcutsContent';
import { dictFor, localeDicts, tFor } from '../setup/localeT';

// KAN-1066. A {token} in a Shortcuts & gestures string draws as a keycap
// (keycaps.ts) and {page} as the tour's link, so a translation that drops,
// adds or translates one shows the wrong key or loses the link.
const TOUR_LINE = 'Find every shortcut in Settings › {page}.';
const NO_MATCH = 'NoShortcutMatches';
const NO_MATCH_HINT = 'Search looks in task names and the ways to do them.';

const KEYS = [
  ...new Set([
    ...SHORTCUT_TASKS.flatMap((task) => [
      task.heading,
      ...task.items.flatMap((item) => [
        item.what,
        ...item.ways.map((w) => w.text),
      ]),
    ]),
    'Search shortcuts and gestures',
    NO_MATCH,
    NO_MATCH_HINT,
    TOUR_LINE,
    UNSET_WAY,
    'WhatsNewShortcutsTitle',
    'WhatsNewShortcutsBody',
  ]),
];

// {{text}} is i18next's, so the single-brace pattern skips doubled braces.
const SINGLE_TOKEN = /(?<!\{)\{([^{}]+)\}(?!\})/g;
const tokens = (text: string) =>
  [...text.matchAll(SINGLE_TOKEN)].map((m) => m[1]).sort();

const en = dictFor('en');
const others = localeDicts.filter(([lang]) => lang !== 'en');

describe.each(others)(
  '%s keeps each Shortcuts string’s tokens',
  (lang, dict) => {
    test.each(KEYS)('%s', (key) => {
      const value = dict[key];
      expect(value?.trim(), `${lang} has no ${key}`).toBeTruthy();
      expect(tokens(value ?? '')).toEqual(tokens(en[key] ?? ''));
    });

    test('the tour line has {page} exactly once', () => {
      expect(dict[TOUR_LINE]?.split('{page}')).toHaveLength(2);
    });

    test('the no-match line keeps {{text}}', () => {
      expect(dict[NO_MATCH]).toContain('{{text}}');
    });

    // en's values equal their keys, so a lookup that misses (':' and '.' are
    // i18next's separators) would still read right there; here it would be English.
    test('every key resolves to its translation through i18next', async () => {
      const t = await tFor(lang);
      for (const key of KEYS) {
        if (key === NO_MATCH) continue;
        expect(t(key), key).toBe(dict[key]);
      }
      expect(t(NO_MATCH, { text: 'x' })).toBe(
        dict[NO_MATCH]?.replace('{{text}}', 'x')
      );
    });
  }
);

test('en has every key, and its strings carry tokens to check', () => {
  for (const key of KEYS) expect(en[key], key).toBeTruthy();
  expect(
    KEYS.filter((key) => tokens(en[key] ?? '').length > 0).length
  ).toBeGreaterThan(20);
});

test('the token pattern sees keycaps and skips {{text}}', () => {
  expect(tokens('{mod}{shift}{Z} or {cmd:open-full-view}')).toEqual([
    'Z',
    'cmd:open-full-view',
    'mod',
    'shift',
  ]);
  expect(tokens(dictFor('en')[NO_MATCH] ?? '')).toEqual([]);
});
