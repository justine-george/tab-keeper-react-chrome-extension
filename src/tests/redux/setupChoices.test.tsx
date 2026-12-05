import { beforeEach, describe, expect, test } from 'vitest';

import { makeTestStore } from '../setup/makeStore';
import { setupChromeFake } from '../setup/chrome.fake';
import { selectSetupChoices } from '../../redux/setupChoices';
import {
  grantCloudConsent,
  noteImportedSessions,
  setAutoSync,
  setDefaultView,
  setLanguage,
  setTheme,
} from '../../redux/slices/settingsDataStateSlice';
import { setHasTabGroupsPermission } from '../../redux/slices/globalStateSlice';
import { Language } from '../../utils/functions/languages';
import { Theme } from '../../utils/constants/theme';

// KAN-1075. What a setup step can change, read the same way at its open and its close.
type Store = ReturnType<typeof makeTestStore>['store'];

beforeEach(() => {
  localStorage.clear();
  setupChromeFake();
});

const choices = (store: Store) => selectSetupChoices(store.getState());

describe('selectSetupChoices', () => {
  test('unchanged state reads equal', () => {
    const { store } = makeTestStore();
    expect(choices(store)).toEqual(choices(store));
  });

  test.each<[string, (store: Store) => void]>([
    ['theme', (s) => s.dispatch(setTheme(Theme.BLUE))],
    ['language', (s) => s.dispatch(setLanguage(Language.FR))],
    ['default view', (s) => s.dispatch(setDefaultView('full'))],
    [
      'sync',
      (s) => {
        s.dispatch(grantCloudConsent());
        s.dispatch(setAutoSync(true));
      },
    ],
    ['tab groups', (s) => s.dispatch(setHasTabGroupsPermission(true))],
    ['imported sessions', (s) => s.dispatch(noteImportedSessions(['b1']))],
  ])('a changed %s reads different', (_, change) => {
    const { store } = makeTestStore();
    const before = choices(store);
    change(store);
    expect(choices(store)).not.toEqual(before);
  });
});
