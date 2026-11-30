import { describe, expect, test, vi } from 'vitest';

import { Language } from '../../../utils/functions/languages';
import {
  MIRRORED_LANGUAGE_KEY,
  mirrorLanguage,
  type MirroredLanguageArea,
} from '../../../utils/functions/mirroredLanguage';

// KAN-642, KAN-1026. The page's language, copied where the worker can read it.

test('installs keep the stored name', () => {
  expect(MIRRORED_LANGUAGE_KEY).toBe('uninstallSurveyLanguage');
});

describe('mirrorLanguage', () => {
  const area = (initial: Record<string, unknown> = {}) => {
    const items = { ...initial };
    const writes: Record<string, unknown>[] = [];
    const value: MirroredLanguageArea = {
      get: async (key) => (key in items ? { [key]: items[key] } : {}),
      set: async (next) => {
        writes.push(next);
        Object.assign(items, next);
      },
    };
    return { area: value, writes };
  };

  test('writes the language the page resolved', async () => {
    const { area: a, writes } = area();
    await expect(mirrorLanguage(a, Language.FR)).resolves.toBe(true);
    expect(writes).toEqual([{ [MIRRORED_LANGUAGE_KEY]: 'fr' }]);
  });

  test('an unchanged language writes nothing', async () => {
    const { area: a, writes } = area({ [MIRRORED_LANGUAGE_KEY]: 'fr' });
    await expect(mirrorLanguage(a, Language.FR)).resolves.toBe(false);
    expect(writes).toEqual([]);
  });

  test('a refused write is logged, not thrown', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a: MirroredLanguageArea = {
      get: async () => ({}),
      set: async () => {
        throw new Error('quota');
      },
    };
    await expect(mirrorLanguage(a, Language.FR)).resolves.toBe(false);
    expect(warn).toHaveBeenCalled();
  });
});
