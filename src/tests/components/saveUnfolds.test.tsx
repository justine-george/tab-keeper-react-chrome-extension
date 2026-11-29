import { afterEach, describe, expect, test } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import UserInputContainer from '../../components/home/leftpane/UserInputContainer';
import { renderWithProviders } from '../setup/renderWithProviders';
import { installFakeLocks, type FakeLocks } from '../setup/fakeLocks';
import { setFoldSavedSessionInTabView } from '../../redux/slices/settingsDataStateSlice';
import { peekSavedSession } from '../../redux/slices/globalStateSlice';
import { startRun } from '../../redux/firstRun';
import { newRun } from '../../utils/functions/firstRun';
import type { RootState } from '../../redux/store';

// KAN-1038 (his pick 11-29): a save in the folded full view unfolds the saved session for good, as its fold button does.

const oneWindow = {
  tabs: [
    { id: 1, title: 'Kagi Search', url: 'https://kagi.com/', active: true },
  ],
  windows: [
    {
      id: 7,
      tabs: [
        { id: 1, title: 'Kagi Search', url: 'https://kagi.com/' },
      ] as chrome.tabs.Tab[],
    },
  ],
};

const SAVE = 'Save all open windows as a session';
const folded = (s: { getState: () => RootState }) =>
  s.getState().settingsDataState.foldSavedSessionInTabView;
const sessions = (s: { getState: () => RootState }) =>
  s.getState().tabContainerDataState.tabGroups.length;

let locks: FakeLocks | undefined;
afterEach(() => {
  locks?.uninstall();
  locks = undefined;
  localStorage.clear();
  history.replaceState(null, '', '?');
});

async function renderRow() {
  const result = await renderWithProviders(<UserInputContainer />, {
    seed: oneWindow,
    seedStore: (store) => {
      store.dispatch(setFoldSavedSessionInTabView(true));
    },
  });
  await act(async () => {});
  return result;
}

describe('a save while the saved session is folded', () => {
  test('the full view: the save unfolds it for good', async () => {
    history.replaceState(null, '', '?view=tab');
    const { store } = await renderRow();
    expect(folded(store)).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: SAVE }));
    expect(sessions(store)).toBe(1);
    expect(folded(store)).toBe(false);
    expect(
      JSON.parse(localStorage.getItem('settingsData') ?? '{}')
    ).toMatchObject({ foldSavedSessionInTabView: false });
  });

  test('the full view, peeking: the peek ends and the setting is off', async () => {
    history.replaceState(null, '', '?view=tab');
    const { store } = await renderRow();
    act(() => {
      store.dispatch(peekSavedSession());
    });
    await userEvent.click(screen.getByRole('button', { name: SAVE }));
    expect(folded(store)).toBe(false);
    expect(store.getState().globalState.isPeekingSavedSession).toBe(false);
  });

  test('the compact view has no fold: the setting is left alone', async () => {
    const { store } = await renderRow();
    await userEvent.click(screen.getByRole('button', { name: SAVE }));
    expect(sessions(store)).toBe(1);
    expect(folded(store)).toBe(true);
  });

  test('the tour here keeps its layout', async () => {
    history.replaceState(null, '', '?view=tab');
    locks = installFakeLocks();
    const { store } = await renderRow();
    await act(async () => {
      await store.dispatch(startRun(newRun('full', 1)));
    });
    await userEvent.click(screen.getByRole('button', { name: SAVE }));
    expect(sessions(store)).toBe(1);
    expect(folded(store)).toBe(true);
  });

  test('nothing saved: nothing unfolds', async () => {
    history.replaceState(null, '', '?view=tab');
    const { store } = await renderWithProviders(<UserInputContainer />, {
      seed: { tabs: [], windows: [{ id: 7, tabs: [] }] },
      seedStore: (s) => {
        s.dispatch(setFoldSavedSessionInTabView(true));
      },
    });
    await act(async () => {});
    await userEvent.click(screen.getByRole('button', { name: SAVE }));
    expect(sessions(store)).toBe(0);
    expect(folded(store)).toBe(true);
  });
});
