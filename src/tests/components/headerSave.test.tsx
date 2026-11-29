import { afterEach, describe, expect, test } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import UserInputContainer from '../../components/home/leftpane/UserInputContainer';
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
