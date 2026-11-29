import { afterEach, describe, expect, test } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import UserInputContainer from '../../components/home/leftpane/UserInputContainer';
import TabGroupEntryContainer from '../../components/home/leftpane/TabGroupEntryContainer';
import {
  provideHeaderSave,
  runHeaderSave,
} from '../../components/home/leftpane/headerSave';
import { renderWithProviders } from '../setup/renderWithProviders';
import { setDefaultSaveScope } from '../../redux/slices/settingsDataStateSlice';
import type { CaptureScope } from '../../utils/functions/capture';

// KAN-1038. The empty state's button saves through the header's own save.
describe('the header save channel', () => {
  test('nothing provided: a run does nothing and says so', async () => {
    await expect(runHeaderSave({ x: 1, y: 2 })).resolves.toBe(false);
  });

  test('a provided save gets the point and the run waits for it', async () => {
    let got: unknown = null;
    let settle = () => {};
    const stop = provideHeaderSave(
      (popFrom) =>
        new Promise<void>((resolve) => {
          got = popFrom;
          settle = resolve;
        })
    );
    let ran: boolean | null = null;
    const run = runHeaderSave({ x: 1, y: 2 }).then((r) => (ran = r));
    await Promise.resolve();
    expect(got).toEqual({ x: 1, y: 2 });
    expect(ran).toBeNull();
    settle();
    await run;
    expect(ran).toBe(true);
    stop();
  });

  test('a stale unprovide leaves the newer save in place', async () => {
    const calls: string[] = [];
    const stopA = provideHeaderSave(async () => void calls.push('A'));
    const stopB = provideHeaderSave(async () => void calls.push('B'));
    stopA();
    await expect(runHeaderSave({ x: 0, y: 0 })).resolves.toBe(true);
    expect(calls).toEqual(['B']);
    stopB();
    await expect(runHeaderSave({ x: 0, y: 0 })).resolves.toBe(false);
  });
});

const twoWindows = {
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
    {
      id: 8,
      tabs: [
        { id: 2, title: 'Example', url: 'https://example.com/' },
      ] as chrome.tabs.Tab[],
    },
  ],
};

afterEach(() => localStorage.clear());

async function renderRow(scope: CaptureScope) {
  const result = await renderWithProviders(<UserInputContainer />, {
    seed: twoWindows,
    seedStore: (store) => store.dispatch(setDefaultSaveScope(scope)),
  });
  await act(async () => {});
  return result;
}

describe('UserInputContainer provides its save', () => {
  test('a run saves under the typed name and empties the field', async () => {
    const { store } = await renderRow('all-windows');
    await userEvent.type(screen.getByRole('textbox'), 'Trip');
    await act(async () => {
      await runHeaderSave({ x: 10, y: 20 });
    });
    const [saved] = store.getState().tabContainerDataState.tabGroups;
    expect(saved.title).toBe('Trip');
    expect(saved.windows).toHaveLength(2);
    expect(screen.getByRole('textbox')).toHaveValue('');
  });

  test('a run saves the scope Default save names', async () => {
    const { store } = await renderRow('current-window');
    await act(async () => {
      await runHeaderSave({ x: 10, y: 20 });
    });
    const [saved] = store.getState().tabContainerDataState.tabGroups;
    expect(saved.windows).toHaveLength(1);
  });

  test('unmounted, nothing is provided', async () => {
    const { unmount } = await renderRow('all-windows');
    unmount();
    await expect(runHeaderSave({ x: 0, y: 0 })).resolves.toBe(false);
  });
});

// Review: the empty state's button goes as the session arrives; a keyboard press must not drop focus to the page.
describe('focus after a save from the empty state', () => {
  afterEach(() => history.replaceState(null, '', '?'));

  test('a keyboard save from its button lands focus on the new session’s row', async () => {
    history.replaceState(null, '', '?view=tab');
    const { store } = await renderWithProviders(
      <>
        <UserInputContainer />
        <TabGroupEntryContainer />
      </>,
      { seed: twoWindows }
    );
    await act(async () => {});
    const hero = screen.getByRole('button', { name: 'Save all open windows' });
    hero.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(document.querySelector('[data-saved-empty-state]')).toBeNull()
    );
    const [saved] = store.getState().tabContainerDataState.tabGroups;
    await waitFor(() =>
      expect(
        document.activeElement
          ?.closest('[data-drag-row-id]')
          ?.getAttribute('data-drag-row-id')
      ).toBe(saved.tabGroupId)
    );
    expect(document.activeElement).toHaveAttribute('aria-keyshortcuts');
  });

  test('a click leaves focus where the click put it', async () => {
    history.replaceState(null, '', '?view=tab');
    await renderWithProviders(
      <>
        <UserInputContainer />
        <TabGroupEntryContainer />
      </>,
      { seed: twoWindows }
    );
    await act(async () => {});
    const field = screen.getByPlaceholderText('Name the new session');
    field.focus();
    // A pointer press that does not take focus (as on a Mac): the save leaves the field focused.
    const hero = screen.getByRole('button', { name: 'Save all open windows' });
    await act(async () => {
      hero.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
    await waitFor(() =>
      expect(document.querySelector('[data-saved-empty-state]')).toBeNull()
    );
    expect(field).toHaveFocus();
  });
});
