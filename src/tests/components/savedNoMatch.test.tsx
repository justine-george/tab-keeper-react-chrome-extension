import { afterEach, describe, expect, test } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';

import MainContainer from '../../components/MainContainer';
import { renderWithProviders } from '../setup/renderWithProviders';
import type { RenderWithProvidersResult } from '../setup/renderWithProviders';
import {
  peekSavedSession,
  setHasTabGroupsPermission,
} from '../../redux/slices/globalStateSlice';
import {
  setFoldSavedSessionInTabView,
  setTheme,
  Theme,
} from '../../redux/slices/settingsDataStateSlice';
import { saveToTabContainerInternal } from '../../redux/slices/tabContainerDataStateSlice';
import { buildSession } from '../fixtures/sessionFixture';
import {
  BLUE_THEME,
  CHALK_THEME,
  CHARCOAL_THEME,
  LIGHT_THEME,
} from '../../utils/constants/themePalettes';
import { classRulesFor } from '../setup/hoverRules';
import { asWritten } from '../setup/asWritten';

// KAN-385 R4. A search that matches nothing puts one composed block where the
// saved session would have been: the detail pane, or the list when there is none.

const NAME = 'Search saved tabs';
const MESSAGE = 'No saved tab matches "zzz"';
const HINT =
  'Search looks in session names, window names, group names, tab titles and links.';

const seedOne = (store: RenderWithProvidersResult['store']) => {
  store.dispatch(setHasTabGroupsPermission(false));
  store.dispatch(
    saveToTabContainerInternal(
      buildSession({ tabGroupId: 'r', title: 'Research' })
    )
  );
};

const render = (
  view: 'popup' | 'tab',
  prepare: (store: RenderWithProvidersResult['store']) => void = () => {}
) => {
  history.replaceState(null, '', view === 'tab' ? '?view=tab' : '/');
  return renderWithProviders(<MainContainer />, {
    seedStore: (store) => {
      seedOne(store);
      prepare(store);
    },
  });
};

const type = async (text: string) => {
  const field = await screen.findByRole('textbox', { name: NAME });
  act(() => {
    fireEvent.change(field, { target: { value: text } });
  });
};

const pane = (name: 'sessions' | 'detail') =>
  document.querySelector(`[data-pane="${name}"]`);

const holds = (name: 'sessions' | 'detail', text: string) =>
  pane(name)?.textContent?.includes(text) ?? false;

const hintCount = () => screen.queryAllByText(HINT).length;
const messageCount = () => screen.queryAllByText(MESSAGE).length;

afterEach(() => {
  history.replaceState(null, '', '/');
});

describe('the popup', () => {
  test('the drawing is hidden from assistive tech and cannot take focus', async () => {
    await render('popup');
    await type('zzz');

    const art = pane('detail')?.querySelector('svg');
    expect(art).toHaveAttribute('aria-hidden', 'true');
    expect(art).toHaveAttribute('focusable', 'false');
  });

  test('the hint is 0.8rem (12.8px at a 16px root)', async () => {
    await render('popup');
    await type('zzz');

    const hint = screen.getByText(HINT);
    expect(getComputedStyle(hint).fontSize).toBe('12.8px');
  });

  test('a match, or spaces alone, shows no block', async () => {
    await render('popup');
    await type('research');
    expect(messageCount()).toBe(0);
    expect(hintCount()).toBe(0);

    await type('   ');
    expect(messageCount()).toBe(0);
    expect(hintCount()).toBe(0);
  });
});

describe('the tab view', () => {
  test('unfolded, the detail column holds it and the list does not', async () => {
    await render('tab', (store) =>
      store.dispatch(setFoldSavedSessionInTabView(false))
    );
    await type('zzz');

    expect(holds('detail', MESSAGE)).toBe(true);
    expect(holds('detail', HINT)).toBe(true);
    expect(holds('sessions', MESSAGE)).toBe(false);
    expect(holds('sessions', HINT)).toBe(false);
    expect(messageCount()).toBe(1);
  });

  // KAN-1068. The column is framed when a session is open, so the block keeps a frame.
  test('in the detail column it sits in a panel', async () => {
    const border = new RegExp(
      `border: 1px solid ${asWritten(LIGHT_THEME.PANEL_BORDER_COLOR).source}`,
      'i'
    );
    const frame = (el: Element) => border.test(classRulesFor(el));
    await render('tab', (store) =>
      store.dispatch(setFoldSavedSessionInTabView(false))
    );
    await type('zzz');
    const block = document.querySelector('[data-no-match]')!;
    expect(frame(block.parentElement!)).toBe(true);
    // CONTROL: the rule text is what a frame looks like to this check.
    expect(frame(block)).toBe(false);
  });

  test('folded but peeking, the detail column draws it and the list does not', async () => {
    await render('tab', (store) => {
      store.dispatch(setFoldSavedSessionInTabView(true));
      store.dispatch(peekSavedSession());
    });
    await type('zzz');

    expect(holds('detail', MESSAGE)).toBe(true);
    expect(holds('sessions', MESSAGE)).toBe(false);
    expect(messageCount()).toBe(1);
  });

  test('a match shows no block in either', async () => {
    await render('tab', (store) =>
      store.dispatch(setFoldSavedSessionInTabView(true))
    );
    await type('research');

    expect(messageCount()).toBe(0);
    expect(hintCount()).toBe(0);
  });
});

describe('the drawing', () => {
  const art = () => {
    const svg = pane('detail')?.querySelector('svg');
    if (!svg) throw new Error('no drawing');
    return svg;
  };

  test('a soft window with two lines and the magnifier over its corner', async () => {
    await render('popup');
    await type('zzz');

    const svg = art();
    expect(svg.querySelectorAll('[data-soft-part="outline"]')).toHaveLength(1);
    expect(svg.querySelectorAll('[data-soft-part="band"]')).toHaveLength(1);
    expect(
      svg.querySelectorAll(`rect[fill="${LIGHT_THEME.HOVER_COLOR}"]`)
    ).toHaveLength(2);
    const lens = svg.querySelector(
      `circle[stroke="${LIGHT_THEME.LABEL_L2_COLOR}"]`
    );
    expect(lens).toHaveAttribute('fill', LIGHT_THEME.PRIMARY_COLOR);
    expect(
      svg.querySelector(`path[stroke="${LIGHT_THEME.LABEL_L2_COLOR}"]`)
    ).not.toBeNull();
  });

  test('it is 6rem by 4.5rem', async () => {
    await render('popup');
    await type('zzz');

    expect(art().style.width).toBe('6rem');
    expect(art().style.height).toBe('4.5rem');
  });

  test.each([
    [Theme.CHALK, CHALK_THEME],
    [Theme.CHARCOAL, CHARCOAL_THEME],
    [Theme.BLUE, BLUE_THEME],
  ])('%s draws it in its own tokens', async (theme, palette) => {
    await render('popup', (store) => store.dispatch(setTheme(theme)));
    await type('zzz');

    const svg = art();
    expect(
      svg.querySelector('[data-soft-part="outline"]')?.getAttribute('stroke')
    ).toBe(palette.PANEL_BORDER_COLOR);
    expect(svg.innerHTML).not.toContain('currentColor');
  });
});
