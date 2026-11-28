import { describe, expect, test } from 'vitest';

import { tooltipWithKeys } from '../../../utils/functions/tooltipWithKeys';
import { localeDicts, tFor } from '../../setup/localeT';

// KAN-1025. Back to your tab's tooltip names its key, read live; no key, no key part.

describe('tooltipWithKeys', () => {
  test('a bound key follows the label in brackets', async () => {
    const t = await tFor('en');
    expect(tooltipWithKeys(t, 'Back to your tab', '⌥⇧F')).toBe(
      'Back to your tab (⌥⇧F)'
    );
  });

  test('an unset key leaves the label alone', async () => {
    const t = await tFor('en');
    expect(tooltipWithKeys(t, 'Back to your tab', '')).toBe('Back to your tab');
  });

  test('Japanese uses full-width brackets', async () => {
    const t = await tFor('ja');
    expect(tooltipWithKeys(t, 'タブに戻る', '⌥⇧F')).toBe('タブに戻る（⌥⇧F）');
  });

  test.each(localeDicts)(
    '%s keeps both the label and the keys',
    async (lang) => {
      const t = await tFor(lang);
      const tip = tooltipWithKeys(t, 'LABEL', 'KEYS');
      expect(tip).toContain('LABEL');
      expect(tip).toContain('KEYS');
      expect(tip).not.toBe('LABEL');
    }
  );
});
