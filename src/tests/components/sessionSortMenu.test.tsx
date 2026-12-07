import { describe, expect, test, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';

import SessionSortMenu from '../../components/home/leftpane/SessionSortMenu';
import { renderWithProviders } from '../setup/renderWithProviders';
import { testI18n } from '../setup/i18nForTests';
import de from '../../../public/locales/de/translation.json';
import type { RenderWithProvidersResult } from '../setup/renderWithProviders';
import {
  saveToTabContainerInternal,
  updateTabGroupTitle,
} from '../../redux/slices/tabContainerDataStateSlice';
import { dropSession } from '../../redux/dropSession';
import { selectShownSessions } from '../../redux/shownSessions';

// KAN-136. The session sort menu; KAN-1095 moved it to the end of the saved
// search row and made each order live and this device's own.
//
// THE TICK EXISTS BECAUSE OF A QUESTION. Looking at the built menu, Justine
// asked: "if I change sort to sort by name, how do I go back?" Having to ask is
// the defect; the tick is the fix. Since KAN-1095 it marks whichever order is on.

const HOUR = 3600_000;
const T0 = Date.UTC(2026, 8, 9, 12, 0, 0);

const session = (
  id: string,
  title: string,
  createdAt: number,
  tabCount = 1
) => ({
  tabGroupId: id,
  title,
  createdTime: '2026-09-09 12:00:00',
  createdAt,
  windowCount: 1,
  tabCount,
  isAutoSave: false,
  isSelected: false,
  windows: [
    {
      windowId: `${id}-w`,
      windowHeight: 100,
      windowWidth: 100,
      windowOffsetTop: 0,
      windowOffsetLeft: 0,
      tabCount,
      title: 'Window',
      tabs: Array.from({ length: tabCount }, (_, i) => ({
        tabId: `${id}-t${i}`,
        favicon: '',
        title: 'Tab',
        url: 'https://a.co',
      })),
    },
  ],
});

const render = () =>
  renderWithProviders(<SessionSortMenu />, {
    seedStore: (store) => {
      // Clock pinned per save (KAN-141): contentModified orders the list.
      vi.useFakeTimers();
      try {
        for (const [id, title, at, tabs] of [
          ['c', 'Cherry', T0 - 2 * HOUR, 9],
          ['a', 'apple', T0 - HOUR, 2],
          ['b', 'Banana', T0, 5],
        ] as const) {
          vi.setSystemTime(at);
          store.dispatch(
            saveToTabContainerInternal(session(id, title, at, tabs))
          );
        }
      } finally {
        vi.useRealTimers();
      }
    },
  });

// By ROLE: the open menu carries the trigger's "Sort sessions" name too.
const trigger = () => screen.getByRole('button', { name: 'Sort sessions' });
const openMenu = () => fireEvent.click(trigger());

const item = (label: string) =>
  screen.getByRole('menuitemradio', { name: label });

const titles = (store: RenderWithProvidersResult['store']) =>
  selectShownSessions(store.getState()).map((g) => g.title);

const pick = (label: string) => {
  openMenu();
  fireEvent.click(item(label));
};

describe('the sort menu', () => {
  test('offers the four sorts, then Your order below a rule', async () => {
    await render();
    openMenu();

    // By ACCESSIBLE NAME: each row also holds aria-hidden ligature text.
    expect(
      screen.getAllByRole('menuitemradio').map((el) => el.textContent)
    ).toEqual([
      expect.stringContaining('Date edited'),
      expect.stringContaining('Date created'),
      expect.stringContaining('Name'),
      expect.stringContaining('Tab count'),
      expect.stringContaining('Your order'),
    ]);
    const rule = screen.getByRole('separator');
    expect(rule.nextElementSibling).toBe(item('Your order'));
  });

  test('de: the orders read in German', async () => {
    await render();
    // Switch AFTER render: renderWithProviders resets the language to en.
    testI18n.addResourceBundle('de', 'translation', de, true, true);
    try {
      await act(async () => {
        await testI18n.changeLanguage('de');
      });
      fireEvent.click(
        screen.getByRole('button', { name: de['Sort sessions'] })
      );

      expect(item('Bearbeitungsdatum')).toBeInTheDocument();
      expect(item('Erstellungsdatum')).toBeInTheDocument();
      expect(item(de['Name'])).toBeInTheDocument();
      expect(item(de['Tab count'])).toBeInTheDocument();
      expect(item(de['Your order'])).toBeInTheDocument();
    } finally {
      await act(async () => {
        await testI18n.changeLanguage('en');
      });
    }
  });

  // What licenses the one-word items: the menu around them says what is sorted.
  test('the menu carries the name the terse items borrow', async () => {
    await render();
    openMenu();

    expect(
      screen.getByRole('menu', { name: 'Sort sessions' })
    ).toBeInTheDocument();
  });

  test('sorting by name reorders the list', async () => {
    const { store } = await render();
    expect(titles(store)).toEqual(['Banana', 'apple', 'Cherry']);

    pick('Name');

    expect(titles(store)).toEqual(['apple', 'Banana', 'Cherry']);
  });

  test('sorting by tab count puts the largest first', async () => {
    const { store } = await render();

    pick('Tab count');

    expect(titles(store)).toEqual(['Cherry', 'Banana', 'apple']);
  });

  test('sorting by date created puts the newest save first', async () => {
    const { store } = await render();
    store.dispatch(
      updateTabGroupTitle({ tabGroupId: 'c', editableTitle: 'Cherry' })
    );

    pick('Date created');

    expect(titles(store)).toEqual(['Banana', 'apple', 'Cherry']);
  });

  test('under Date edited, an edit takes its session to the top', async () => {
    const { store } = await render();

    store.dispatch(
      updateTabGroupTitle({ tabGroupId: 'c', editableTitle: 'Cherry' })
    );

    expect(titles(store)[0]).toBe('Cherry');
  });

  test('the sort holds: under Name, an edit leaves the session in its place', async () => {
    const { store } = await render();
    pick('Name');

    store.dispatch(
      updateTabGroupTitle({ tabGroupId: 'c', editableTitle: 'Cherry' })
    );

    expect(titles(store)).toEqual(['apple', 'Banana', 'Cherry']);
  });
});

describe('the tick says which order you are in', () => {
  // Through aria-checked: the tick glyph is decorative (KAN-56).
  test('Date edited is checked on a list never sorted or dragged', async () => {
    await render();
    openMenu();

    expect(item('Date edited')).toHaveAttribute('aria-checked', 'true');
    expect(item('Your order')).toHaveAttribute('aria-checked', 'false');
  });

  test('a picked sort is checked, and only it', async () => {
    await render();
    pick('Date created');
    openMenu();

    expect(
      screen
        .getAllByRole('menuitemradio')
        .filter((el) => el.getAttribute('aria-checked') === 'true')
    ).toEqual([item('Date created')]);
  });

  test('after a drag, Your order is checked', async () => {
    const { store } = await render();
    pick('Name');

    await act(async () => {
      await store.dispatch(dropSession('c', 0));
    });
    openMenu();

    expect(item('Your order')).toHaveAttribute('aria-checked', 'true');
  });
});

describe('the button says which order is on', () => {
  const dot = (container: HTMLElement) =>
    container.querySelector('[data-trigger-mark]');

  test('the tooltip names the order', async () => {
    await render();
    expect(trigger()).toHaveAttribute('data-tooltip', 'Sort: Date edited');

    pick('Tab count');

    expect(trigger()).toHaveAttribute('data-tooltip', 'Sort: Tab count');
  });

  test('a dot under Date created, Name and Tab count; none under Date edited or Your order', async () => {
    const { container } = await render();
    const marked: Record<string, boolean> = {};
    marked['Date edited'] = dot(container) !== null;
    for (const label of ['Date created', 'Name', 'Tab count', 'Your order']) {
      pick(label);
      marked[label] = dot(container) !== null;
    }

    expect(marked).toEqual({
      'Date edited': false,
      'Date created': true,
      Name: true,
      'Tab count': true,
      'Your order': false,
    });
  });

  test('the dot is hidden from a screen reader: the tooltip and the tick carry it', async () => {
    const { container } = await render();
    pick('Name');

    expect(dot(container)).toHaveAttribute('aria-hidden', 'true');
  });
});

// His 12-07 look at the search row: the arrows stood larger than the glass and
// the / beside them. The glyph is the glass's size; the target stays full.
test('the arrows are drawn at the glass size in a full-size target', async () => {
  await render();
  const box = trigger();
  const glyph = box.querySelector('.material-symbols-outlined');

  expect(glyph && getComputedStyle(glyph).fontSize).toBe('20px');
  // 20px + 6px each side: the 32px box a 24px glyph gets with its 4px.
  expect(getComputedStyle(box).padding).toBe('6px');
});
