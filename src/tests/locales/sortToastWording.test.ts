import { describe, expect, test } from 'vitest';

import { dictFor } from '../setup/localeT';

// KAN-1100. Fixes from the 2.7.0 native review of the drag toast (KAN-1095).
const TOAST = 'SessionsStayWhereDragged';
const NAME = '$t({{order}})';

// Each locale's quote marks for a name in running text, as the file uses them.
const MARKS = {
  de: ['„', '“'],
  es: ['«', '»'],
  fr: ['«\u00a0', '\u00a0»'],
  it: ['«', '»'],
  pt: ['“', '”'],
  sv: ['”', '”'],
} as const;

describe('the drag toast quotes the sort name', () => {
  // Bare, a capitalised menu name lands mid-sentence ("nach Name sortieren").
  for (const [lang, [open, close]] of Object.entries(MARKS)) {
    test(lang, () => {
      expect(dictFor(lang)[TOAST]).toContain(`${open}${NAME}${close}`);
    });
  }

  // The only strings that put ASCII quotes round Undo; the files use their own marks.
  test.each(['de', 'es', 'it', 'pt', 'hi'])(
    '%s has no ASCII quotes',
    (lang) => {
      expect(dictFor(lang)[TOAST]).not.toContain('"');
    }
  );
});

describe('words the app already uses', () => {
  // "Ångra ett släpp": the sessions stay where they are dropped.
  test('sv says släpper', () => {
    expect(dictFor('sv')[TOAST]).toContain('där du släpper dem');
  });

  // सेशन is the app's word (108 strings); the other Undo mentions quote it “…”.
  test('hi says सेशन and quotes Undo', () => {
    const hi = dictFor('hi')[TOAST];
    expect(hi).toContain('सेशन');
    expect(hi).not.toContain('सत्र');
    expect(hi).toContain('“पूर्ववत”');
  });
});
