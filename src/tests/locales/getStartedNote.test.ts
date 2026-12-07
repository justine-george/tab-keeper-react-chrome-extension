import { describe, expect, test } from 'vitest';

import { dictFor, localeDicts } from '../setup/localeT';

// KAN-1091. The note above Get started names the button. Bare at a sentence's
// start it reads as a verb ("Kom igång öppnar…"), so it is quoted the way each
// language quotes button names. Korean marks it with an object particle instead.
const NOTE = 'Get started opens the full view in a new tab.';
const OPEN = '„“”«"「';
const CLOSE = '“”»"」';
const quoted = (label: string) =>
  new RegExp(`[${OPEN}]\\s?${label}\\s?[${CLOSE}]`, 'u');

describe.each(localeDicts.filter(([lang]) => lang !== 'en' && lang !== 'ko'))(
  '%s Get started note',
  (lang, dict) => {
    test('quotes the button label', () => {
      expect(dict[NOTE], lang).toMatch(quoted(dict['Get started']));
    });
  }
);

describe('ko Get started note', () => {
  const ko = dictFor('ko');
  test('marks the label with an object particle', () => {
    expect(ko[NOTE].startsWith(`${ko['Get started']}를 `)).toBe(true);
  });
});
