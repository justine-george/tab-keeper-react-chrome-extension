import { afterEach, describe, expect, test } from 'vitest';
import { act } from '@testing-library/react';

import UserInputContainer from '../../components/home/leftpane/UserInputContainer';
import { renderWithProviders } from '../setup/renderWithProviders';
import { buildContainer, buildSession } from '../fixtures/sessionFixture';
import { replaceState } from '../../redux/slices/tabContainerDataStateSlice';
import type { RootState } from '../../redux/store';
import { SAMPLE_ID_PREFIX } from '../../utils/functions/sampleSession';
import { importBookmarkSessions } from '../../redux/bookmarkImport';

// KAN-1038. The empty state's button is the invite now, so the KAN-828 ring is gone;
// what stays is the record that this device's list has held a session of the user's (the pop is once per install).

const marks = (ids: string[]) => ids.map((id) => ({ id, dateAdded: null }));
const hasHad = (store: { getState: () => RootState }) =>
  store.getState().settingsDataState.hasHadSavedSession;

afterEach(() => localStorage.clear());

describe('the save ring', () => {
  test('is not drawn on an empty, settled list', async () => {
    await renderWithProviders(<UserInputContainer />);
    expect(document.querySelector('[data-save-invite]')).toBeNull();
  });
});

describe('the list has held a session', () => {
  test('marked when a session of the user’s arrives, and it stays after a delete-all', async () => {
    const { store } = await renderWithProviders(<UserInputContainer />);
    expect(hasHad(store)).toBe(false);
    act(() => {
      store.dispatch(replaceState(buildContainer([buildSession()])));
    });
    act(() => {
      store.dispatch(replaceState(buildContainer([])));
    });
    expect(hasHad(store)).toBe(true);
    expect(
      JSON.parse(localStorage.getItem('settingsData') ?? '{}')
    ).toMatchObject({ hasHadSavedSession: true });
  });

  // The tour saves the sample (KAN-7), which is no session of the user's.
  test('the tour’s sample does not mark it', async () => {
    const { store } = await renderWithProviders(<UserInputContainer />, {
      seedStore: (s) => {
        s.dispatch(
          replaceState(
            buildContainer([
              buildSession({ tabGroupId: `${SAMPLE_ID_PREFIX}tour` }),
            ])
          )
        );
      },
    });
    act(() => {
      store.dispatch(replaceState(buildContainer([])));
    });
    expect(hasHad(store)).toBe(false);
  });

  // KAN-862 R14. An import marks the list as held but leaves the first-save pop to come.
  test('imported sessions alone keep the pop to come', async () => {
    const { store } = await renderWithProviders(<UserInputContainer />, {
      seedStore: (s) => {
        s.dispatch(
          importBookmarkSessions([
            {
              bookmarks: marks(['f']),
              session: buildSession({ tabGroupId: 'i' }),
            },
          ])
        );
      },
    });
    expect(hasHad(store)).toBe(true);
    expect(store.getState().settingsDataState.hasHadOnlyImportedSessions).toBe(
      true
    );
  });

  test('a session no import made, landing beside them, ends it', async () => {
    const imported = buildSession({ tabGroupId: 'i' });
    const { store } = await renderWithProviders(<UserInputContainer />, {
      seedStore: (s) => {
        s.dispatch(
          importBookmarkSessions([
            { bookmarks: marks(['f']), session: imported },
          ])
        );
      },
    });
    act(() => {
      store.dispatch(
        replaceState(
          buildContainer([buildSession({ tabGroupId: 'synced' }), imported])
        )
      );
    });
    expect(store.getState().settingsDataState.hasHadOnlyImportedSessions).toBe(
      false
    );
    expect(
      JSON.parse(localStorage.getItem('settingsData') ?? '{}')
    ).toMatchObject({ hasHadOnlyImportedSessions: false });
  });
});
