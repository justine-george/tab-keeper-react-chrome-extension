import { afterEach, describe, expect, test } from 'vitest';
import { act } from '@testing-library/react';

import TabGroupEntryContainer from '../../components/home/leftpane/TabGroupEntryContainer';
import RightPane from '../../components/home/rightpane/RightPane';
import { renderWithProviders } from '../setup/renderWithProviders';
import { buildContainer, buildSession } from '../fixtures/sessionFixture';
import { replaceState } from '../../redux/slices/tabContainerDataStateSlice';
import { setSearchInputText } from '../../redux/slices/globalStateSlice';
import { setFoldSavedSessionInTabView } from '../../redux/slices/settingsDataStateSlice';

// KAN-1038. Nothing saved yet draws once, where there is room: the detail pane when the layout has one, else the list.

const drawn = () =>
  [...document.querySelectorAll('[data-saved-empty-state]')].map((el) =>
    el.getAttribute('data-saved-empty-state')
  );

function BothPanes() {
  return (
    <>
      <TabGroupEntryContainer />
      <RightPane />
    </>
  );
}

type FoldAction = ReturnType<typeof setFoldSavedSessionInTabView>;
const fold =
  (folded: boolean) => (store: { dispatch: (a: FoldAction) => unknown }) => {
    store.dispatch(setFoldSavedSessionInTabView(folded));
  };

afterEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '?');
});

describe('the empty state', () => {
  test('the popup: the detail pane draws it, the list draws nothing', async () => {
    await renderWithProviders(<BothPanes />, { seedStore: fold(true) });
    expect(drawn()).toEqual(['pane']);
  });

  test('the full view folded: the list draws it (no detail pane is mounted)', async () => {
    history.replaceState(null, '', '?view=tab');
    await renderWithProviders(<TabGroupEntryContainer />, {
      seedStore: fold(true),
    });
    expect(drawn()).toEqual(['list']);
  });

  test('the full view open: the detail pane only', async () => {
    history.replaceState(null, '', '?view=tab');
    await renderWithProviders(<BothPanes />, { seedStore: fold(false) });
    expect(drawn()).toEqual(['pane']);
  });

  test('a search with nothing saved: neither', async () => {
    await renderWithProviders(<BothPanes />, {
      seedStore: (store) => {
        store.dispatch(setSearchInputText('trip'));
      },
    });
    expect(drawn()).toEqual([]);
  });

  test('sessions arriving by sync take its place', async () => {
    const { store } = await renderWithProviders(<BothPanes />);
    expect(drawn()).toEqual(['pane']);
    act(() => {
      store.dispatch(replaceState(buildContainer([buildSession()])));
    });
    expect(drawn()).toEqual([]);
  });

  test('while the first load is still to come, sessions on disk mean nothing drawn; after a load of nothing, it', async () => {
    localStorage.setItem(
      'tabContainerData',
      JSON.stringify(buildContainer([buildSession()]))
    );
    const { store } = await renderWithProviders(<BothPanes />);
    expect(drawn()).toEqual([]);
    // A load takes what is on disk (KAN-666: a save never drops what it did not see).
    const nothing = buildContainer([]);
    localStorage.setItem('tabContainerData', JSON.stringify(nothing));
    act(() => {
      store.dispatch(replaceState(nothing));
    });
    expect(drawn()).toEqual(['pane']);
  });

  test('the old lines are gone', async () => {
    history.replaceState(null, '', '?view=tab');
    await renderWithProviders(<TabGroupEntryContainer />, {
      seedStore: fold(true),
    });
    expect(document.body.textContent).not.toContain('appear here');
  });
});
