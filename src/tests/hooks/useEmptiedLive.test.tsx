import { afterEach, describe, expect, test } from 'vitest';
import { act } from '@testing-library/react';

import { useEmptiedLive } from '../../hooks/useEmptiedLive';
import { useIsSavedListEmpty } from '../../hooks/useIsSavedListEmpty';
import { renderWithProviders } from '../setup/renderWithProviders';
import { buildContainer, buildSession } from '../fixtures/sessionFixture';
import { replaceState } from '../../redux/slices/tabContainerDataStateSlice';
import { setSearchInputText } from '../../redux/slices/globalStateSlice';

// KAN-1038. The empty state fades in only after the last session goes, never as the page opens on it.

function Probe() {
  const emptied = useEmptiedLive(useIsSavedListEmpty());
  return <output data-emptied={String(emptied)} />;
}
const answer = () =>
  document.querySelector('[data-emptied]')?.getAttribute('data-emptied');

afterEach(() => localStorage.clear());

describe('useEmptiedLive', () => {
  test('false on a page that opens empty', async () => {
    await renderWithProviders(<Probe />);
    expect(answer()).toBe('false');
  });

  test('false on a page that opens empty and is searched, then cleared', async () => {
    const { store } = await renderWithProviders(<Probe />);
    act(() => {
      store.dispatch(setSearchInputText('trip'));
    });
    act(() => {
      store.dispatch(setSearchInputText(''));
    });
    expect(answer()).toBe('false');
  });

  test('false while sessions exist', async () => {
    await renderWithProviders(<Probe />, {
      seedStore: (s) => {
        s.dispatch(replaceState(buildContainer([buildSession()])));
      },
    });
    expect(answer()).toBe('false');
  });

  test('true once they go, and it stays true', async () => {
    const { store } = await renderWithProviders(<Probe />, {
      seedStore: (s) => {
        s.dispatch(replaceState(buildContainer([buildSession()])));
      },
    });
    act(() => {
      store.dispatch(replaceState(buildContainer([])));
    });
    expect(answer()).toBe('true');
    act(() => {
      store.dispatch(replaceState(buildContainer([])));
    });
    expect(answer()).toBe('true');
  });

  test('a session loaded after a page opened empty, then deleted: true', async () => {
    const { store } = await renderWithProviders(<Probe />);
    expect(answer()).toBe('false');
    act(() => {
      store.dispatch(replaceState(buildContainer([buildSession()])));
    });
    expect(answer()).toBe('false');
    act(() => {
      store.dispatch(replaceState(buildContainer([])));
    });
    expect(answer()).toBe('true');
  });
});
